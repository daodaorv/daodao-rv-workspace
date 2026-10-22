// Rebuild the baseline only for a fresh MySQL database. PostgreSQL history stays archived.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const schema = fileURLToPath(new URL('../prisma/schema.prisma', import.meta.url));
const migration = fileURLToPath(new URL('../prisma/migrations/20261021000000_mysql_baseline/migration.sql', import.meta.url));
if (process.argv.includes('--annotate-text')) {
  const content = readFileSync(schema, 'utf8').replace(/model (\w+) \{([\s\S]*?)\n\}/g, (model, name, body) => {
    const indexed = new Set();
    for (const match of body.matchAll(/(?:@@(?:id|index|unique)\(|fields:\s*)\[([^\]]+)\]/g)) {
      for (const field of match[1].split(',')) indexed.add(field.trim().replace(/\(.*/, ''));
    }
    return `model ${name} {${body.replace(/^(\s+)(\w+)(\s+)String(\??)([^\n]*)/gm, (line, indent, field, spacing, nullable, attrs) => {
      if (attrs.includes('@db.') || /@(id|unique|default)\b/.test(attrs) || indexed.has(field)) return line;
      return `${indent}${field}${spacing}String${nullable}${attrs.trimEnd()} @db.LongText`;
    })}\n}`;
  });
  writeFileSync(schema, content);
}
const cli = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url));
execFileSync(process.execPath, [cli, 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schema, '--script', '--output', migration], { stdio: 'inherit' });
// Preserve PostgreSQL's case-sensitive identifiers and unique strings.
const sql = readFileSync(migration, 'utf8').replaceAll('utf8mb4_unicode_ci', 'utf8mb4_bin');
writeFileSync(migration, sql);
const tables = [...sql.matchAll(/CREATE TABLE `(\w+)`/g)].map((match) => match[1]).reverse();
writeFileSync(migration.replace(/migration\.sql$/, 'down.sql'),
  '-- DESTRUCTIVE: only apply to the exact MySQL database after a verified backup.\n-- Prisma does not execute this file automatically. Roll back business constraints first.\nSET FOREIGN_KEY_CHECKS = 0;\n' +
  tables.map((table) => `DROP TABLE \`${table}\`;`).join('\n') + '\nSET FOREIGN_KEY_CHECKS = 1;\n');
