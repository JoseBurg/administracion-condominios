import { build, loadEnv } from 'vite'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
const github = process.argv.includes('--github')
const outDir = github ? 'app' : 'preview'
const env = loadEnv('github', process.cwd())
const browserKey = env.VITE_FIREBASE_BROWSER_KEY
if (github && (!browserKey || browserKey === env.VITE_FIREBASE_API_KEY))
  throw Error('Falta una clave web específica para GitHub Pages en VITE_FIREBASE_BROWSER_KEY.')
let hasBrowserKey = false
await build({ mode: github ? 'github' : 'pages', base: './', build: { outDir, emptyOutDir: true } })
const licenses = []
for (const module of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'zod',
  '@fontsource-variable/inter',
]) {
  const dir = join('node_modules', module)
  const license = (await readdir(dir)).find((f) => /^licen[sc]e(\.txt|\.md)?$/i.test(f))
  if (!license) throw new Error('Falta licencia de ' + module)
  licenses.push(module + '\n' + (await readFile(join(dir, license), 'utf8')))
}
if (github)
  licenses.push(
    'Firebase JavaScript SDK · Copyright Google LLC\n' +
      (await readFile('node_modules/typescript/LICENSE.txt', 'utf8')),
  )
await writeFile(
  join(outDir, 'LICENCIAS.txt'),
  licenses
    .join('\n\n')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trimEnd() + '\n',
)
for (const f of await readdir(join(outDir, 'assets'))) {
  const content = await readFile(join(outDir, 'assets', f), 'utf8')
  if (github) {
    if (content.includes(browserKey)) hasBrowserKey = true
    if (
      /\.woff2$/.test(f) ||
      content.includes('demo-portico') ||
      content.includes('gestion@example.test') ||
      (env.VITE_FIREBASE_API_KEY && content.includes(env.VITE_FIREBASE_API_KEY))
    )
      throw Error('Revisar archivos publicados')
    continue
  }
  if (
    /\.(woff2|png)$/.test(f) ||
    /AIzaSy|administracion-condomini-1ab49|firestore\.googleapis\.com|identitytoolkit\.googleapis\.com/.test(
      content,
    )
  )
    throw Error('El paquete de demostración contiene recursos de producción o no incluidos.')
}
if (github && !hasBrowserKey) throw Error('Falta el identificador de Firebase en la compilación.')
