import { Client } from 'pg'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'

const url = process.env.MIGRATION_DATABASE_URL
if (!url) throw new Error('Define MIGRATION_DATABASE_URL con el rol de migración.')
const client = new Client({ connectionString: url })
await client.connect()
try {
  await client.query('begin')
  await client.query("select pg_advisory_xact_lock(hashtext('portico.migrations'))")
  await client.query(`create table if not exists public.portico_migrations (
   file text primary key, sha text not null, applied timestamptz default now()
 )`)
  const role = await client.query(
    "select rolname from pg_roles where rolname='portico_web' and not rolsuper and not rolbypassrls",
  )
  if (!role.rowCount) throw new Error('Crea el rol restringido portico_web antes de migrar.')
  await client.query('select id,email,"emailVerified" from neon_auth."user" limit 0')
  const dir = new URL('../db/', import.meta.url)
  for (const name of (await readdir(dir)).filter((s) => s.endsWith('.sql')).sort()) {
    const sql = (await readFile(new URL(name, dir), 'utf8')).replaceAll('\r\n', '\n')
    const hash = createHash('sha256').update(sql).digest('hex')
    const prev = await client.query('select sha from public.portico_migrations where file=$1', [name])
    if (prev.rowCount) {
      if (prev.rows[0].sha !== hash) throw new Error('Migración ya aplicada y modificada ' + name)
      continue
    }
    await client.query(sql)
    await client.query('insert into public.portico_migrations(file,sha) values ($1,$2)', [name, hash])
    console.info('Aplicada', name)
  }
  await client.query('commit')
} catch (e) {
  await client.query('rollback')
  throw e
} finally {
  await client.end()
}
