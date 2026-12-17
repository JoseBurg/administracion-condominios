import { memory } from './memory.ts'
import type { Firestore } from 'firebase/firestore'
import { createStore } from '../src/cloud/store.ts'
import { nowMonth } from '../src/model.ts'
import { populate } from './populate.ts'
import type { Command } from '../worker/schema.ts'

async function initialize() {
  const db = memory() as unknown as Firestore
  const manager = createStore(db, { uid: 'manager', email: 'gestion@example.test' })
  const resident = createStore(db, { uid: 'resident', email: 'dueno@example.test' })
  await populate(async (_, c) => {
    if ('building' in c && c.op !== 'view')
      await manager({ op: 'view', building: c.building, period: nowMonth() })
    return manager(c)
  })
  return { manager, resident }
}
let demo: ReturnType<typeof initialize> | undefined
export async function run<T>(role: string | null, cmd: Command) {
  demo ??= initialize()
  const { manager, resident } = await demo
  return (role === 'manager' ? manager : resident)<T>(cmd)
}
