import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'
import type { Rpc } from '../worker/api.ts'

export const rootEmail = 'gestion@example.test'
export async function sandbox() {
  const db = new PGlite()
  await db.exec(`create schema neon_auth;
 create table neon_auth."user"(id text primary key,email text unique,"emailVerified" boolean);
 insert into neon_auth."user" values
 ('manager','gestion@example.test',true),('resident','dueno@example.test',true),
 ('other','otra@example.test',true),('unsigned','pendiente@example.test',false);
 create role portico_web;begin;`)
  for (const file of (await readdir('db')).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.exec(await readFile('db/' + file, 'utf8'))
    } catch (e) {
      throw new Error(file + ' ' + (e as Error).message)
    }
  }
  await db.exec('commit;set role portico_web;')
  const run: Rpc = async (id, cmd) => {
    const r = await db.query<{ result: unknown }>('select portico.command($1,$2,$3::jsonb) result', [
      id,
      rootEmail,
      JSON.stringify(cmd),
    ])
    return r.rows[0].result
  }
  return { db, run }
}
