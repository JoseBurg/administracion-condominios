import { createServer, preview } from 'vite'
export default async function start() {
  if (process.env.PORTICO_PAGES === '1') {
    const server = await preview({
      mode: 'pages',
      build: { outDir: 'preview' },
      preview: { host: '127.0.0.1', port: 5190, strictPort: true },
      logLevel: 'warn',
    })
    return async () => {
      await server.close()
    }
  }
  const server = await createServer({
    mode: process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'development',
    server: { port: 5190 },
    logLevel: 'warn',
  })
  await server.listen()
  return async () => {
    await server.close()
  }
}
