import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'
import type { Rpc } from '../worker/api.ts'
import { assess } from '../src/arrears.ts'
import { nowMonth, type View, type Session, type Due } from '../src/model.ts'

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
    if (cmd.op === 'statement') {
      const session = (await run(id, { op: 'session' })) as Session
      const b = session.buildings.find((b) => b.id === cmd.building)
      if (!b) throw Error('P_ACCESS')
      const dues: Due[] = []
      for (let year = Number(b.starts.slice(0, 4)); year <= Number(nowMonth().slice(0, 4)); year++) {
        const v = (await run(id, { op: 'view', building: b.id, period: String(year) })) as View
        if (!v.units.some((u) => u.id === cmd.unit)) throw Error('P_ACCESS')
        dues.push(...v.dues.filter((d) => d.unit === cmd.unit))
      }
      return dues
    }
    const r = await db.query<{ result: unknown }>('select portico.command($1,$2,$3::jsonb) result', [
      id,
      rootEmail,
      JSON.stringify(cmd),
    ])
    const result = r.rows[0].result
    if (cmd.op === 'view') {
      const v = result as View
      v.dues = v.dues.map((d) => {
        const { installments, manual, ...due } = d as Due & {
          installments: { date: string; value: number }[]
          manual: number | null
        }
        return assess(
          due,
          v.units.find((u) => u.id === d.unit)!,
          installments,
          manual === null ? [] : [{ unit: d.unit, month: d.month, amount: manual }],
        )
      })
    }
    return result
  }
  return { db, run }
}
