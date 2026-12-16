import { createServer } from 'vite'
export default async function start() {
  const server = await createServer({ server: { port: 5190 }, logLevel: 'warn' })
  await server.listen()
  return async () => {
    await server.close()
  }
}
