import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { today, nowMonth, shift, periodName } from '../src/model.ts'
async function enter(page: Page, role: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Entrar como ' + role }).click()
  await expect(page.locator('.workspace h1')).toBeVisible()
}
test('administración · cambio de edificio, tarifas, cobro, corrección y cierre de sesión', async ({
  page,
}) => {
  await enter(page, 'administrador')
  const building = page.getByLabel('Condominio', { exact: true })
  await building.selectOption({ label: 'Torre Coral' })
  await expect(page.getByText('Resumen financiero')).toBeVisible()
  await expect(page.locator('.donut')).toContainText('4')
  await page.getByText('Configuración', { exact: true }).click()
  await page.getByRole('button', { name: 'Nueva unidad' }).click()
  await page.getByLabel('Identificador').fill('TEST')
  await page.getByLabel('Cuota específica').fill('3141.77')
  await page.getByRole('button', { name: 'Agregar unidad' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'TEST' })).toContainText('3,141.77')
  await page.getByRole('navigation').getByText('Cuotas').click()
  await page.getByRole('row').filter({ hasText: 'TEST' }).getByText('Cobrar').click()
  await expect(page.getByLabel('Monto')).toHaveValue('3141.77')
  await page.getByText('Guardar movimiento').click()
  await expect(page.getByRole('row').filter({ hasText: 'TEST' })).toContainText('Pagada')
  await page.getByText('Movimientos', { exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'TEST' }).click()
  await page.getByText('Corregir').click()
  await page.getByLabel('Monto').fill('3141.55')
  await page.getByLabel('Motivo').fill('Ajuste del pago')
  await page.getByText('Guardar corrección').click()
  await expect(page.locator('table')).toContainText('+3,141.55')
  await page.getByText('Reportes', { exact: true }).click()
  await page.getByLabel('Mes', { exact: true }).selectOption('')
  await expect(page.getByText('Reporte anual', { exact: false })).toBeVisible()
  const file = page.waitForEvent('download')
  await page.getByText('Descargar CSV').click()
  expect((await file).suggestedFilename()).toMatch(/reporte-20\d\d.csv/)
  await page.getByLabel('Cerrar sesión').click()
  await expect(page.getByText('Entrar como propietario')).toBeVisible()
})
test('propietario móvil · consulta, impresión y límites de acceso', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await enter(page, 'propietario')
  await expect(page.getByText('Nuevo movimiento')).toHaveCount(0)
  await expect(page.getByText('Configuración')).toHaveCount(0)
  await expect(page.locator('.owner-summary')).toContainText('101')
  await expect(page.locator('.ledger .symbol svg').first()).toBeVisible()
  await page.getByText('Ver mis cuotas').click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Cobrar|Ajustar mora/ })).toHaveCount(0)
  await page.getByText('Estado de cuenta', { exact: true }).click()
  const account = page.getByRole('dialog')
  await expect(account.getByRole('combobox')).toContainText('101')
  await expect(account.getByRole('combobox')).not.toContainText('102')
  await expect(account.getByLabel('Vista previa')).toHaveValue(/Apartamento 101/)
  expect(await account.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await expect(account.getByRole('button', { name: 'Cobrar' })).toHaveCount(0)
  await account.getByLabel('Cerrar ventana').click()
  await page.getByText('Reportes', { exact: true }).click()
  await expect(page.locator('.paper')).toContainText('Reporte mensual')
  await expect(page.getByRole('button', { name: 'Para grupos' })).toHaveCount(0)
  await expect(page.locator('.journal')).not.toContainText('comentario')
  await expect(page.locator('.paper')).toContainText('Mis pagos del período')
  await expect(page.locator('.report-ring')).toHaveCount(2)
  await page.getByLabel('Mes', { exact: true }).selectOption('')
  await expect(page.locator('.paper')).toContainText('Reporte anual')
  await expect(page.locator('.paper')).not.toContainText('example.test')
  await expect(page.locator('.paper')).not.toContainText('Pórtico')
  await expect(page).not.toHaveTitle(/Pórtico/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('header')).not.toBeVisible()
  await expect(page.locator('.report-figures')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(
    await page
      .locator('.paper .building-title')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThan(24)
  expect((await page.pdf({ format: 'A4' })).length).toBeGreaterThan(1000)
})
test('desglose en reporte y retiro del cobro de apertura con constancia del pago', async ({ page }) => {
  await enter(page, 'administrador')
  const dlg = page.getByRole('dialog'),
    nav = page.getByRole('navigation'),
    paper = page.locator('.paper')
  await page.getByLabel('Nuevo condominio').click()
  await dlg.getByLabel('Nombre').fill('Prueba de apertura')
  await dlg.getByLabel('Saldo inicial').fill('10000')
  await dlg.getByLabel('Cuota base').fill('5800')
  await dlg.getByText('Crear condominio').click()
  await page.getByRole('button', { name: 'Nueva unidad' }).click()
  await dlg.getByLabel('Identificador').fill('101')
  await dlg.getByText('Agregar unidad').click()
  await expect(page.getByRole('row').filter({ hasText: '101' })).toBeVisible()
  await nav.getByText('Cuotas').click()
  await page.getByText('Cobrar', { exact: true }).click()
  await dlg.getByLabel('Categoría').selectOption('Cuota y mora')
  await dlg.getByLabel('Monto total con mora').fill('6090.75')
  await dlg.getByLabel('Mora incluida').fill('290.75')
  await dlg.getByText('Guardar movimiento').click()
  await expect(page.locator('tbody')).toContainText('Pagada')
  await nav.getByText('Reportes').click()
  await expect(paper.locator('.letterhead')).toContainText('Prueba de apertura')
  await expect(paper.locator('.report-figures')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(paper.locator('.category-line').filter({ hasText: 'Mora' })).toContainText('290.75')
  await expect(paper.locator('.category-line').filter({ hasText: 'Cuota' })).toContainText('5,800.00')
  await expect(paper).toContainText('16,090.75')
  await expect(paper.locator('.journal tbody tr')).toHaveCount(1)
  await expect(paper.locator('.journal tbody')).toContainText('Mora RD$ 290.75')
  await expect(paper.locator('.journal tbody')).toContainText('16,090.75')
  await expect(paper.locator('.period-net')).toContainText('+RD$6,090.75')
  await expect(paper).not.toContainText('Pórtico')
  await page.getByLabel('Mes', { exact: true }).selectOption('')
  await expect(paper).toContainText('Reporte anual')
  await expect(paper.locator('.journal tbody tr')).toHaveCount(1)
  await expect(paper.locator('.period-net')).toContainText('Balance del año')
  const pending = page.waitForEvent('download')
  await page.getByText('Descargar CSV').click()
  const csv = await readFile(await (await pending).path(), 'utf8')
  expect(csv).toContain('"Cuota","5800","0"')
  expect(csv).toContain('"Mora","290.75","0"')
  expect(csv).not.toMatch(/Pórtico|Cuota y mora sin desglose/)
  expect(csv).toContain('"Categoría","Comentario","Apartamento"')
  expect(csv).toContain('"6090.75","5800","290.75","16090.75"')
  await nav.getByText('Cuotas').click()
  await page.getByText('Ver cobro').click()
  await dlg.getByText('Ya incluido en el saldo inicial').click()
  await dlg.getByRole('checkbox').check()
  await dlg.getByText('Retirar de caja y conservar pago').click()
  await expect(page.locator('tbody')).toContainText('Saldo inicial')
  await expect(page.locator('tbody')).toContainText('Pagada')
  await nav.getByText('Reportes').click()
  await expect(paper.locator('.emphasis')).toContainText('10,000.00')
  await expect(paper.locator('.category-line')).toHaveCount(0)
  await expect(paper.locator('.category-empty')).toHaveCount(2)
  await expect(paper.locator('.report-figures')).not.toContainText('NaN')
  await nav.getByText('Movimientos').click()
  await expect(page.getByText('Sin movimientos en estas fechas.')).toBeVisible()
  await nav.getByText('Cuotas').click()
  await page.getByText('Ver cobro').click()
  await dlg.getByText('Eliminar aplicación').click()
  await dlg.getByLabel('Motivo').fill('Prueba de reversión')
  await dlg.getByText('Eliminar aplicación').click()
  await expect(page.locator('tbody')).toContainText('Sin pago')
  await page.getByText('Ya pagada').click()
  await dlg.getByRole('checkbox').check()
  await dlg.getByText('Aplicar sin registrar ingreso').click()
  await expect(page.locator('tbody')).toContainText('Pagada')
})
test('mora automática, cobro solo de la cuota, recordatorio individual y cobro de la mora', async ({
  page,
}) => {
  await enter(page, 'administrador')
  const prev = shift(nowMonth(), -1),
    dlg = page.getByRole('dialog')
  await page.getByLabel('Condominio', { exact: true }).selectOption({ label: 'Residencial Jacaranda' })
  await expect(page.locator('.donut')).toBeVisible()
  await page.getByRole('navigation').getByText('Configuración').click()
  await page.getByText('Nueva unidad', { exact: true }).click()
  await dlg.getByLabel('Identificador').fill('A08')
  await dlg.getByLabel('Primera cuota').fill(prev)
  await dlg.getByLabel('Cuota específica').fill('6900')
  await dlg.getByLabel('Fijar fecha límite').check()
  await dlg.getByLabel('Día límite de pago').fill('15')
  await dlg.getByLabel('Mora (%)').fill('5')
  await dlg.getByText('Agregar unidad').click()
  await expect(page.getByRole('row').filter({ hasText: 'A08' })).toContainText('Día 15 · 5%')
  await page.getByRole('navigation').getByText('Cuotas').click()
  await page.getByLabel('Unidad', { exact: true }).selectOption({ label: 'A08' })
  const open = page.getByRole('button', { name: 'Estado de cuenta' })
  const prior = dlg.locator('.account-row').filter({ hasText: periodName(prev) })
  await open.click()
  await expect(prior).toContainText('7,245.00')
  await prior.getByText('Cobrar').click()
  await expect(dlg.getByLabel('Categoría')).toHaveValue('Cuota y mora')
  await expect(dlg.getByLabel('Monto total')).toHaveValue('7245.00')
  await expect(dlg.getByLabel('Mora incluida')).toHaveValue('345.00')
  await dlg.getByLabel('Categoría').selectOption('Cuota')
  await expect(dlg.getByLabel('Monto')).toHaveValue('6900.00')
  await dlg.getByText('Guardar movimiento').click()
  await expect(dlg).not.toBeVisible()
  await open.click()
  await dlg.getByRole('combobox').selectOption({ label: 'A08' })
  await expect(prior).toContainText('Solo mora')
  await expect(prior).toContainText('345.00')
  await expect(dlg.getByLabel('Vista previa')).toHaveValue(/mora RD\$ 345.00/)
  await expect(dlg.getByLabel('Vista previa')).not.toHaveValue(/@example|Apartamento 101/)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.account-print')).toBeVisible()
  await expect(page.locator('.account-print')).toContainText('Apartamento A08')
  await expect(page.locator('#root')).not.toBeVisible()
  expect((await page.pdf({ format: 'A4' })).length).toBeGreaterThan(5000)
  await page.emulateMedia({ media: 'screen' })
  await prior.getByText('Cobrar').click()
  await expect(dlg.getByLabel('Categoría')).toHaveValue('Mora')
  await expect(dlg.getByLabel('Monto')).toHaveValue('345.00')
  await dlg.getByText('Guardar movimiento').click()
  await expect(dlg).not.toBeVisible()
  await open.click()
  await dlg.getByRole('combobox').selectOption({ label: 'A08' })
  await expect(dlg.getByLabel('Vista previa')).toHaveValue(/Apartamento A08/)
  await expect(prior).toHaveCount(0)
  await dlg.getByLabel('Cerrar ventana').click()
  await page.getByLabel('Unidad', { exact: true }).selectOption({ label: 'A08' })
  await page.getByRole('button', { name: /Ajustar mora de A08/ }).click()
  await dlg.getByLabel('Mora total del mes').fill('123.50')
  await dlg.getByLabel('Motivo del ajuste').fill('Revisión puntual de mora')
  await dlg.getByText('Guardar ajuste').click()
  await expect(dlg).not.toBeVisible()
  await page.getByLabel('Unidad', { exact: true }).selectOption({ label: 'A08' })
  await expect(page.getByRole('row').filter({ hasText: 'A08' })).toContainText('123.50')
  await expect(page.getByRole('row').filter({ hasText: 'A08' })).toContainText('Ajustada')
})
test('reporte de grupos omite propietarios, comentarios, saldos y unidades al día', async ({ page }) => {
  await enter(page, 'administrador')
  const nav = page.getByRole('navigation'),
    dlg = page.getByRole('dialog')
  await page.getByLabel('Nuevo condominio').click()
  await dlg.getByLabel('Nombre').fill('Torre privada')
  await dlg.getByLabel('Dirección').fill('Dirección confidencial')
  await dlg.getByLabel('Saldo inicial').fill('65432')
  await dlg.getByLabel('Cuota base').fill('5000')
  await dlg.getByText('Crear condominio').click()
  for (const label of ['1A', '2A', '3A']) {
    await page.getByRole('button', { name: 'Nueva unidad' }).click()
    await dlg.getByLabel('Identificador').fill(label)
    await dlg.getByText('Agregar unidad').click()
    await expect(page.getByRole('row').filter({ hasText: label })).toBeVisible()
  }
  await nav.getByText('Movimientos').click()
  await page.getByText('Importar', { exact: true }).click()
  await dlg.locator('textarea').fill(
    [
      [today(), 'Cuota referencia privada 1A', '', '5000', '70432'],
      [today(), 'Cuota comprobante 2A', '', '5000', '75432'],
      [today(), 'Cuota abono 3A', '', '1250', '76682'],
      [today(), 'Mantenimiento interno', '100', '', '76582'],
    ]
      .map((r) => r.join('\t'))
      .join('\n'),
  )
  await dlg.getByText('Comprobar y revisar').click()
  await dlg.getByRole('checkbox').check()
  await dlg.getByRole('button', { name: /Importar 4/ }).click()
  await expect(dlg).not.toBeVisible()
  await nav.getByText('Reportes').click()
  await expect(page.locator('.journal tbody tr')).toHaveCount(4)
  await expect(page.locator('.journal')).toContainText('Cuota referencia privada 1A')
  await expect(page.locator('.journal .journal-balance').first()).toHaveText('76,582.00')
  await expect(page.locator('.report-ring .ring-value')).toHaveCount(2)
  await page.getByRole('button', { name: 'Para grupos' }).click()
  const sheet = page.locator('.group-sheet')
  await expect(sheet.locator('th')).toHaveCount(2)
  await expect(sheet.locator('tbody tr')).toHaveCount(1)
  await expect(sheet).toContainText('3,750.00')
  await expect(page.locator('.paper')).toHaveCount(0)
  await nav.getByText('Cuotas').click()
  await page.getByRole('button', { name: /Ajustar mora de 2A/ }).click()
  await dlg.getByLabel('Mora total').fill('125')
  await dlg.getByLabel('Motivo').fill('Motivo privado')
  await dlg.getByText('Guardar ajuste').click()
  await expect(dlg).not.toBeVisible()
  await nav.getByText('Reportes').click()
  await page.getByRole('button', { name: 'Para grupos' }).click()
  await expect(sheet.locator('th')).toHaveCount(3)
  await page.getByLabel('Mes', { exact: true }).selectOption('')
  await expect(page.getByRole('button', { name: 'Para grupos' })).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet.locator('tbody tr')).toHaveCount(2)
  await expect(sheet.locator('tbody tr').first().locator('td')).toHaveText(['2A', '', '125.00'])
  await expect(sheet.locator('tbody tr').last().locator('td')).toHaveText(['3A', '3,750.00', ''])
  await expect(sheet).not.toContainText('1A')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  const content = (await readFile(await (await download).path(), 'utf8')).trim().split(/\r?\n/)
  expect(content).toEqual([
    '"Apartamento","Cuota pendiente (RD$)","Mora pendiente (RD$)"',
    '"2A","","125"',
    '"3A","3750",""',
  ])
  const png = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Imagen' }).click()
  const img = await readFile(await (await png).path())
  expect(img.subarray(1, 4).toString()).toBe('PNG')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('body')).not.toContainText('Cuota referencia privada')
  await expect(page.locator('header')).not.toBeVisible()
  await expect(page.locator('.group-intro')).not.toBeVisible()
  await expect(sheet).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(
    /Torre privada|1A|Pórtico|Motivo|202[0-9]|CSV|Saldo|Ingresos|65000|76,582/,
  )
  expect((await page.pdf({ format: 'A4' })).length).toBeGreaterThan(1000)
})
test('alta de condominio y bloque de Excel', async ({ page }) => {
  await enter(page, 'administrador')
  await page.getByLabel('Nuevo condominio').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nombre').fill('Condominio de ensayos')
  await dialog.getByLabel('Cuota base').fill('4700')
  await dialog.getByText('Crear condominio').click()
  await expect(page.getByText('Nueva unidad')).toBeVisible()
  await page.getByRole('navigation').getByText('Movimientos').click()
  await page.getByText('Importar', { exact: true }).click()
  await page.locator('textarea').fill(today() + '\tDevolución\t\t250.75\t250.75')
  await page.getByText('Comprobar y revisar').click()
  await dialog.getByRole('checkbox').check()
  await page.getByText('Importar 1 movimiento', { exact: false }).click()
  await expect(page.locator('tbody')).toContainText('+250.75')
})
test('el PDF conserva los iconos y colores de Movimientos y agrupa ocho gastos en cuatro filas', async ({
  page,
}) => {
  await enter(page, 'administrador')
  const dlg = page.getByRole('dialog'),
    nav = page.getByRole('navigation')
  await page.getByLabel('Nuevo condominio').click()
  await dlg.getByLabel('Nombre').fill('Torre del Mar')
  await dlg.getByLabel('Cuota base').fill('5000')
  await dlg.getByText('Crear condominio').click()
  await page.getByRole('button', { name: 'Nueva unidad' }).click()
  await dlg.getByLabel('Identificador').fill('1A')
  await dlg.getByText('Agregar unidad').click()
  await expect(page.getByRole('row').filter({ hasText: '1A' })).toBeVisible()
  await nav.getByText('Movimientos').click()
  await page.getByText('Importar', { exact: true }).click()
  const items: [string, number][] = [
    ['Cuota 1A', 5000],
    ['Nómina', -800],
    ['Gasoil', -700],
    ['Factura de gas', -600],
    ['Agua', -500],
    ['Limpieza', -400],
    ['Electricidad', -300],
    ['Retiro de basura', -200],
    ['Impuesto bancario', -100],
    ['Devolución', 50],
  ]
  let balance = 0
  const date = today()
  await dlg.locator('textarea').fill(
    items
      .map(([concept, amount]) => {
        balance += amount
        return [date, concept, amount < 0 ? -amount : '', amount > 0 ? amount : '', balance].join('\t')
      })
      .join('\n'),
  )
  await dlg.getByText('Comprobar y revisar').click()
  await dlg.getByRole('checkbox').check()
  await dlg.getByRole('button', { name: /Importar 10/ }).click()
  await expect(page.locator('.ledger tbody tr')).toHaveCount(items.length)
  const appearance = (table: string) =>
    page.locator(table + ' tbody tr').evaluateAll((rows) =>
      rows.map((row) => {
        const icon = row.querySelector('.symbol svg')!
        const symbol = getComputedStyle(icon.parentElement!)
        const badge = row.querySelector('.tag')!
        const amount = row.querySelector('.movement-amount')!
        return {
          icon: icon.innerHTML,
          stroke: getComputedStyle(icon).color,
          background: symbol.backgroundColor,
          category: badge.textContent,
          tag: [getComputedStyle(badge).color, getComputedStyle(badge).backgroundColor],
          amount: [amount.textContent, getComputedStyle(amount).color],
        }
      }),
    )
  const ledger = await appearance('.ledger')
  expect(new Set(ledger.map((row) => row.icon)).size).toBe(3)
  const badge = (name: string) => ledger.find((row) => row.category === name)?.tag
  expect(badge('Cuota')).toEqual(['rgb(8, 120, 91)', 'rgb(233, 246, 239)'])
  expect(badge('Nómina')).toEqual(['rgb(166, 72, 46)', 'rgb(253, 240, 232)'])
  expect(badge('Devolución')).toEqual(['rgb(102, 81, 151)', 'rgb(242, 239, 253)'])
  await nav.getByText('Reportes').click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.journal .symbol svg')).toHaveCount(items.length)
  expect(await appearance('.journal')).toEqual(ledger)
  await expect(page.locator('.report-ring path').first()).toHaveCSS('fill', 'rgb(4, 116, 196)')
  const categories = page.locator('.paired-legend .category-line')
  await expect(categories).toHaveCount(8)
  const positions = await categories.evaluateAll((lines) =>
    lines.map((line) => {
      const { x, y } = line.getBoundingClientRect()
      return [x, y]
    }),
  )
  expect(new Set(positions.map(([x]) => x)).size).toBe(2)
  expect(new Set(positions.map(([, y]) => y)).size).toBe(4)
})
