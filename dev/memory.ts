// Solo se empaqueta para la muestra pública. Sin persistencia, usuarios reales ni red.
type Values = Record<string, unknown>
type Ref = { db: Database; path: string; group?: string; filters?: Condition[] }
type Database = { rows: Map<string, Values> }
type Condition = { key: string; op: string; value: string | string[] | number | null }
export function memory(): Database {
  return { rows: new Map([['platformAdmins/manager', { enabled: true }]]) }
}
function ref(base: Database | Ref, ...parts: string[]): Ref {
  const db = 'rows' in base ? base : base.db
  return { db, path: [...('path' in base ? [base.path] : []), ...parts].join('/') }
}
export const doc = ref,
  collection = ref
export function collectionGroup(db: Database, group: string): Ref {
  return { db, path: '', group }
}
export const where = (key: string, op: string, value: string | string[] | null): Condition => ({
  key,
  op,
  value,
})
export const limit = (value: number): Condition => ({ op: 'limit', key: '', value })
export const orderBy = (key: string, op: string): Condition => ({ key, op, value: '' })
export const query = (base: Ref, ...filters: Condition[]): Ref => ({ ...base, filters })
export const serverTimestamp = () => new Date().toISOString()
function snapshot(r: Ref) {
  const parent = r.path.split('/').slice(0, -2).join('/')
  const data = structuredClone(r.db.rows.get(r.path))
  return {
    exists: () => !!data,
    data: () => data,
    ref: { ...r, parent: { parent: { db: r.db, path: parent } } },
  }
}
export async function getDocFromServer(r: Ref) {
  return snapshot(r)
}
export async function getDocsFromServer(q: Ref) {
  const { db } = q
  let paths = [...db.rows.keys()].filter((path) =>
    q.group ? path.split('/').at(-2) === q.group : path.slice(0, path.lastIndexOf('/')) === q.path,
  )
  for (const { key, op, value } of q.filters ?? []) {
    if (op === 'limit') paths = paths.slice(0, Number(value))
    else if (op === 'desc')
      paths.sort((a, b) => Number(db.rows.get(b)![key]) - Number(db.rows.get(a)![key]))
    else
      paths = paths.filter((path) => {
        const x = db.rows.get(path)![key] as string
        if (Array.isArray(value)) return op === 'in' && value.includes(x)
        return op === '==' ? x === value : value !== null && (op === '>=' ? x >= value : x <= value)
      })
  }
  return { docs: paths.map((path) => snapshot({ db, path })) }
}
function update(r: Ref, data: Values) {
  r.db.rows.set(r.path, { ...r.db.rows.get(r.path), ...structuredClone(data) })
}
export async function updateDoc(r: Ref, data: Values) {
  update(r, data)
}
export async function runTransaction<T>(db: Database, fn: (t: object) => Promise<T>) {
  const operations: (() => void)[] = []
  const result = await fn({
    get: getDocFromServer,
    set: (r: Ref, data: Values) => operations.push(() => db.rows.set(r.path, structuredClone(data))),
    update: (r: Ref, data: Values) => operations.push(() => update(r, data)),
    delete: (r: Ref) => operations.push(() => db.rows.delete(r.path)),
  })
  operations.forEach((op) => op())
  return result
}
