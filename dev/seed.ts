import { sandbox } from './database.ts'
import { populate } from './populate.ts'
export async function seed() {
  const db = await sandbox()
  await populate(db.run)
  return db
}
