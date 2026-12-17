import { defineConfig } from 'vite'
import { handle, json } from './worker/api.ts'
import type { seed } from './dev/seed.ts'

// La simulación pertenece únicamente al servidor de desarrollo en loopback.
export default defineConfig({
  server: {
    host: '127.0.0.1',
    strictPort: true,
    fs: { deny: ['**/.env*', '**/.dev.vars*', '**/.git/**', '**/private/**'] },
  },
  plugins: [
    {
      name: 'portico-local',
      apply: (_, env) => env.command === 'serve' && env.mode === 'development',
      configureServer(server) {
        let db: ReturnType<typeof seed> | undefined
        server.middlewares.use('/api', async (req, res) => {
          try {
            if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '')) {
              res.writeHead(403).end()
              return
            }
            let response: Response
            if (req.url === '/config') response = json({ demo: true })
            else {
              const chunks: Buffer[] = []
              for await (const chunk of req) chunks.push(chunk)
              const request = new Request('http://' + req.headers.host + '/api/rpc', {
                method: 'POST',
                headers: req.headers as Record<string, string>,
                body: Buffer.concat(chunks),
              })
              db ??= (await import('./dev/seed.ts')).seed()
              const { run } = await db
              const identity =
                req.headers.authorization === 'Bearer manager'
                  ? 'manager'
                  : req.headers.authorization === 'Bearer resident'
                    ? 'resident'
                    : null
              response = await handle(request, async () => identity, run)
            }
            res.writeHead(response.status, Object.fromEntries(response.headers))
            res.end(await response.text())
          } catch (e) {
            console.error((e as Error).message)
            res.writeHead(500).end('Error en la base local')
          }
        })
      },
    },
  ],
})
