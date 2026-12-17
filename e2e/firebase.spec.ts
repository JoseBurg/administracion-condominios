import { test, expect } from '@playwright/test'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { setDoc, doc, type Firestore } from 'firebase/firestore'

test('Firebase · registro, verificación de correo, acceso y persistencia del edificio', async ({
  page,
  request,
}) => {
  const email = 'pruebas-' + crypto.randomUUID() + '@example.test'
  const password = crypto.randomUUID()
  const auth = 'http://127.0.0.1:9099'
  const env = await initializeTestEnvironment({
    projectId: 'demo-portico',
    firestore: { host: '127.0.0.1', port: 8087 },
  })
  try {
    await page.goto('/')
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    await page.getByLabel('Correo electrónico').fill(email)
    await page.getByLabel('Contraseña', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    await expect(page.getByRole('status')).toContainText('verificación')
    const result = await request.get(auth + '/emulator/v1/projects/demo-portico/oobCodes')
    const { oobCodes } = await result.json()
    const link = oobCodes.find((item: { email: string }) => item.email === email)
    expect(link).toBeTruthy()
    const verified = await request.post(
      auth + '/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-only',
      { data: { oobCode: link.oobCode } },
    )
    expect(verified.ok()).toBeTruthy()
    await page.getByLabel('Correo electrónico').fill(email)
    await page.getByLabel('Contraseña', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page.locator('code')).toBeVisible()
    const uid = await page.locator('code').innerText()
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'platformAdmins', uid), {
        enabled: true,
      })
    })
    await page.getByText('Comprobar permisos').click()
    await page.getByRole('main').getByText('Nuevo condominio').click()
    await page.getByLabel('Nombre').fill('Edificio de ensayo')
    await page.getByLabel('Cuota base').fill('3600')
    await page.getByText('Crear condominio').click()
    await expect(page.getByText('Nueva unidad')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Condominio', { exact: true })).toContainText('Edificio de ensayo')
    await page.getByLabel('Cerrar sesión').click()
    await expect(page.getByRole('button', { name: 'Continuar con Google' })).toBeVisible()
  } finally {
    await env.cleanup()
  }
})
