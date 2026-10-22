// One-time generation from the preserved PostgreSQL development schema metadata.
// This command only reads PostgreSQL and writes MySQL migration source files.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function query(sql) {
  return execFileSync('docker', ['exec', 'daodao-postgres', 'psql', '-U', 'daodao', '-d', 'daodao_dev', '-At', '-c', sql], { encoding: 'utf8' })
    .trim().split(/\r?\n/).filter(Boolean).map((row) => JSON.parse(row));
}
const checks = query("SELECT json_build_object('table',c.relname,'name',con.conname,'definition',pg_get_constraintdef(con.oid)) FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid WHERE con.contype='c' AND c.relnamespace='public'::regnamespace ORDER BY c.relname,con.conname");
const indexes = query("SELECT json_build_object('table',tablename,'name',indexname,'definition',indexdef) FROM pg_indexes WHERE schemaname='public' AND indexdef LIKE '%WHERE%' ORDER BY tablename,indexname");
function mysql(expression) {
  return expression.replace(/::(?:text|bigint|integer)/g, '')
    .replace(/= ANY \(ARRAY\[([^\]]+)\]\)/g, 'IN ($1)')
    .replace(/'01:00:00'::interval/g, 'INTERVAL 1 HOUR')
    .replace(/"([A-Za-z]\w*)"/g, '`$1`');
}
const quote = (value) => `\`${value}\``;
const baseline = readFileSync(fileURLToPath(new URL('../prisma/migrations/20261021000000_mysql_baseline/migration.sql', import.meta.url)), 'utf8');
const foreignKeys = new Map();
for (const match of baseline.matchAll(/ALTER TABLE `(\w+)` ADD CONSTRAINT `[^`]+` FOREIGN KEY \(`(\w+)`\)/g)) {
  foreignKeys.set(match[1], [...(foreignKeys.get(match[1]) ?? []), match[2]]);
}
const triggerChecks = new Map();
const statements = checks.map((check) => {
  let expression = mysql(check.definition);
  if (check.name === 'CooperationServiceOrder_handover_charge_check') {
    expression = "CHECK ((`handoverAmountCents` IS NULL AND `handoverChargedAt` IS NULL) OR (`handoverAmountCents` IS NOT NULL AND `handoverAmountCents` >= 0 AND `handoverChargedAt` IS NOT NULL AND `status` = 'completed' AND (`services` = JSON_ARRAY('handover') OR (JSON_LENGTH(`services`) = 2 AND JSON_CONTAINS(`services`, JSON_ARRAY('pickup','return'))))))";
  }
  if ((foreignKeys.get(check.table) ?? []).some((field) => new RegExp('`' + field + '`|\\b' + field + '\\b').test(expression))) {
    // MySQL rejects CHECKs that reference columns participating in cascading FKs.
    // A BEFORE trigger preserves both the FK action and the check predicate.
    const predicate = expression.replace(/^CHECK\s*/, '');
    triggerChecks.set(check.table, [...(triggerChecks.get(check.table) ?? []), { name: check.name, predicate }]);
    return null;
  }
  return `ALTER TABLE ${quote(check.table)} ADD CONSTRAINT ${quote(check.name)} ${expression};`;
}).filter(Boolean);
const down = statements.map((statement) => statement.replace(/ADD CONSTRAINT `([^`]+)` .*/, 'DROP CHECK `$1`;'));
for (const [table, predicates] of triggerChecks) {
  for (const event of ['INSERT', 'UPDATE']) {
    const body = predicates.map(({ name, predicate }) => {
      const scoped = predicate.replace(/`(\w+)`/g, 'NEW.`$1`').replace(/(?<![\w.`'])\b(kind|status|version|id|days|mode|role)\b(?![\w`'])/g, 'NEW.`$1`');
      return `IF NOT ${scoped} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '${name}'; END IF;`;
    }).join('\n');
    statements.push(`CREATE TRIGGER ${quote(`${table}_checks_${event.toLowerCase()}`)} BEFORE ${event} ON ${quote(table)} FOR EACH ROW BEGIN\n${body}\nEND;`);
    down.push(`DROP TRIGGER ${quote(`${table}_checks_${event.toLowerCase()}`)};`);
  }
}
for (const index of indexes) {
  const match = index.definition.match(/USING btree \((.*?)\) WHERE (.*)$/);
  if (!match) throw new Error(`Unsupported partial index: ${index.name}`);
  const fields = match[1].split(',').map((field) => field.trim().replaceAll('"', ''));
  const condition = mysql(match[2]);
  // Casting is required for fields stored as LONGTEXT; the source indexed strings
  // in this schema are business identifiers, bounded at 191 by the MySQL contract.
  const expressions = fields.map((field) => `(CASE WHEN ${condition} THEN CAST(${quote(field)} AS CHAR(191)) COLLATE utf8mb4_bin ELSE NULL END)`);
  statements.push(`CREATE UNIQUE INDEX ${quote(index.name)} ON ${quote(index.table)} (${expressions.join(', ')});`);
  down.push(`DROP INDEX ${quote(index.name)} ON ${quote(index.table)};`);
}
const destination = fileURLToPath(new URL('../prisma/migrations/20261021000100_mysql_business_constraints/', import.meta.url));
mkdirSync(destination, { recursive: true });
writeFileSync(`${destination}/migration.sql`, `-- Preserve ${checks.length} CHECK constraints and ${indexes.length} conditional unique indexes from PostgreSQL.\n${statements.join('\n\n')}\n`);
writeFileSync(`${destination}/down.sql`, '-- Manual rollback only; Prisma does not execute this file automatically.\n' + down.reverse().join('\n') + '\n');
console.log(`MYSQL_CONSTRAINT_GENERATE_PASS checks=${checks.length} conditionalUnique=${indexes.length}`);
