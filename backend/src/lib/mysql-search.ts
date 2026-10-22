import { Prisma } from '@prisma/client'

function identifier(value: string) {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) throw new Error('Invalid search identifier')
  return Prisma.raw(`\`${value}\``)
}

/** Keep PostgreSQL's explicit insensitive searches without weakening binary unique keys.
 * Identifiers are application-owned; all search values remain bound parameters.
 * The returned IDs must be combined with the caller's existing authorization filters.
 */
export async function insensitiveWhere(
  prisma: Pick<Prisma.TransactionClient, '$queryRaw'>,
  table: string,
  fields: string[],
  value: string,
  mode: 'contains' | 'equals' = 'contains'
) {
  if (!fields.length) throw new Error('Search fields are required')
  const pattern = mode === 'contains' ? `%${value}%` : value
  const predicates = fields.map(field => mode === 'contains'
    ? Prisma.sql`LOWER(${identifier(field)}) LIKE LOWER(${pattern})`
    : Prisma.sql`LOWER(${identifier(field)}) = LOWER(${pattern})`)
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM ${identifier(table)} WHERE ${Prisma.join(predicates, ' OR ')}
  `)
  return { id: { in: rows.map(row => row.id) } }
}
