import AuthOverlay from '../src/components/ui/AuthOverlay'
import LogoutConfirmModal from '../src/components/ui/LogoutConfirmModal'
import DiscardChangesModal from '../src/components/ui/DiscardChangesModal'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import PosPayment from '../src/components/PosPayment'
import PosCatalog from '../src/components/PosCatalog'
import { groupActivity, stockGroups } from '../src/utils/moduleAnalytics'
import { readFileSync } from 'node:fs'

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', company_id: 'c1', full_name: 'Persona de prueba', role: 'admin' },
    isAdmin: true, isPlatformAdmin: true,
  }),
}))
vi.mock('../src/context/ThemeContext', () => ({ useTheme: () => ({ isDark: false }) }))
vi.mock('../src/lib/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('../src/services/companySettingsService', () => ({
  companySettingsService: { getCached: () => ({ id: 'c1', name: 'Empresa de prueba', plan: 'pro' }) }
}))
vi.mock('../src/services/productsService', () => ({
  productsService: {
    getCached: () => [{ id: 'p1', name: 'Monitor', stock: 10, cost_price: 450, sale_price: 650, min_stock: 5 }],
    hasCache: () => true
  }
}))
vi.mock('../src/services/salesService', () => ({
  salesService: {
    getCached: () => [{ id: 's1', status: 'pagado', payment_method: 'efectivo', created_at: new Date().toISOString(),
      items: [{ product_id: 'p1', quantity: 1, unit_price: 650 }], total: 650 }],
    hasCache: () => true, saleTotal: sale => sale.total
  }
}))

const pages = import.meta.glob('../src/pages/*.jsx')
const router = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const routes = Array.from(router.matchAll(/<Route path="([^"]+)" element=\{(?:<ProtectedRoute[^>]*>)?<(\w+)/g),
  ([, path, page]) => [path, page])

describe('Pantallas del ERP', () => {
  it('incluye todas las páginas en la verificación', () => {
    expect(new Set(routes.map(([, name]) => name)).size).toBe(Object.keys(pages).length)
  })

  it('muestra el cliente vinculado por client_id aunque la venta no incluya su nombre', async () => {
    const { salesService } = await import('../src/services/salesService')
    const { clientsService } = await import('../src/services/clientsService')
    const { default: Sales } = await pages['../src/pages/Sales.jsx']()
    const [sale] = salesService.getCached()
    const sales = vi.spyOn(salesService, 'getCached').mockReturnValue([{ ...sale, client_id: 'c2' }])
    const clients = vi.spyOn(clientsService, 'getCached').mockReturnValue([
      { id: 'c1', name: 'Otro comprador' }, { id: 'c2', name: 'Cliente vinculado' }
    ])
    try {
      const html = renderToStaticMarkup(<StaticRouter location="/ventas"><Sales /></StaticRouter>)
      expect(html).toContain('Cliente vinculado')
    } finally {
      clients.mockRestore()
      sales.mockRestore()
    }
  })

  it('muestra diez ventas por página y permite avanzar si hay más resultados', async () => {
    const { salesService } = await import('../src/services/salesService')
    const { default: Sales } = await pages['../src/pages/Sales.jsx']()
    const [sale] = salesService.getCached()
    const rows = Array.from({ length: 11 }, (_, i) => ({
      ...sale, id: 'venta-' + i, client_name: 'Comprador ' + (i + 1),
    }))
    const cached = vi.spyOn(salesService, 'getCached').mockReturnValue(rows)
    try {
      const html = renderToStaticMarkup(<StaticRouter location="/ventas"><Sales /></StaticRouter>)
      expect(html).toContain('Comprador 10')
      expect(html).not.toContain('Comprador 11')
      expect(html).toContain('1–10 de 11 ventas')
      expect(html).toContain('Página siguiente')
    } finally {
      cached.mockRestore()
    }
  })

  it('ofrece el acceso personal sin atajos de cuentas de demostración', async () => {
    const { default: Login } = await pages['../src/pages/Login.jsx']()
    const html = renderToStaticMarkup(<StaticRouter location="/login"><Login /></StaticRouter>)
    expect(html).toMatch(/autocomplete="username"/i)
    expect(html).toMatch(/autocomplete="current-password"/i)
    expect(html).toContain('href="/signup"')
    expect(html).toContain('Google')
    expect(html).toContain('Inicia sesión con un enlace mágico')
    expect(html).toContain('/login-bg.jpg')
    expect(html).toContain('/logo.png')
    expect(html).not.toContain('account-layout')
    expect(html).not.toMatch(/acceso rápido|admin|vendedor|account-demo/i)
  })

  it.each(routes)('renderiza %s (%s)', async (path, page) => {
    const { default: Page } = await pages['../src/pages/' + page + '.jsx']()
    const markup = renderToStaticMarkup(
      <StaticRouter location={path === '*' ? '/inexistente' : path.replace(':id', 'p1')}>
        <Page />
      </StaticRouter>
    )
    expect(markup).toBeTruthy()
    expect(markup).not.toMatch(/\bNaN\b|\bundefined\b/)
    if (page === 'Sales') expect(markup).toContain('650.00')
    if (page === 'NewSale') {
      expect(markup).toContain('Tu carrito está vacío')
      expect(markup).toContain('0 uds.')
      expect(markup).toContain('Monitor')
      expect(markup).toMatch(/<button[^>]*class="pos-pay"[^>]*disabled/)
    }
    if (page === 'Dashboard') {
      const shortcuts = markup.split('Acciones rápidas')[1]?.split('</section>')[0]
      for (const label of ['Nueva cotización', 'Nuevo cliente', 'Nuevo producto', 'Nuevo movimiento', 'Nuevo proveedor', 'Por cobrar']) {
        expect(shortcuts).toContain(label)
      }
    }
  })
})

describe('Punto de venta', () => {
  const props = { fmt: n => 'S/ ' + n.toFixed(2), total: 85.50, subtotal: 90, discount: 4.50,
    igvAmount: 13.04, paymentStatus: 'pagado', paymentMethod: 'efectivo' }
  it.each([['100', 'Vuelto', '14.50'], ['80', 'Falta', '5.50'], ['85.50', 'Vuelto', '0.00']])(
    'calcula el cambio con %s soles recibidos', (cashReceived, label, expected) => {
      const html = renderToStaticMarkup(<PosPayment {...props} cashReceived={cashReceived} />)
      expect(html).toContain(label + ' <b>S/ ' + expected)
    })
  it('muestra el vencimiento al vender a crédito', () => {
    const html = renderToStaticMarkup(<PosPayment {...props} paymentStatus="pendiente" dueDate="2026-12-31" />)
    expect(html).toContain('2026-12-31')
    expect(html).toContain('Registrar venta a crédito')
    expect(html).not.toContain('Efectivo recibido')
  })
  it('ofrece el QR del medio de pago configurado', () => {
    const html = renderToStaticMarkup(<PosPayment {...props} paymentMethod="yape" paymentConfig={{ yape: { qr_image: 'qr' } }} />)
    expect(html).toContain('Mostrar QR de Yape')
  })
  it('desactiva productos agotados y los que ya tienen todo el stock en el carrito', () => {
    const products = [0, 1, 2].map(stock => ({ id: stock, name: 'Equipo ' + stock, stock, sale_price: 1 }))
    const html = renderToStaticMarkup(<PosCatalog products={products} categories={[]} fmt={props.fmt} quantities={new Map([[1, 1]])} />)
    expect(html.match(/<button[^>]*class="pos-product"[^>]*disabled/g)).toHaveLength(2)
    expect(html).toContain('Agotado')
  })
})

describe('Gráficos de los módulos', () => {
  it('calcula el ticket del periodo sin anulaciones y muestra productos con existencias', async () => {
    const { default: DashboardAnalytics } = await import('../src/components/DashboardAnalytics')
    const today = '2026-12-11'
    const invoices = [
      { day: today, total: 75, status: 'pagado' },
      { day: today, total: 25, status: 'pendiente' },
      { day: today, total: 150, status: 'anulado' },
      { day: '2026-10-01', total: 80, status: 'pagado' },
    ]
    const stock = { physical: 4, available: 3, distribution: [{ name: 'Equipo', qty: 28 }] }
    const html = renderToStaticMarkup(
      <StaticRouter>
        <DashboardAnalytics invoices={invoices} movements={[]} stock={stock} today={today}
          currency="S/" formatMoney={value => 'S/ ' + value.toFixed(2)} />
      </StaticRouter>
    )
    expect(html).toContain('Ticket promedio</dt><dd>S/ 50.00')
    expect(html).toContain('Operaciones</dt><dd>2')
    expect(html).toContain('3 de 4')
  })

  it('no asigna actividad a meses sin ventas al cruzar un año', () => {
    const records = [{ created_at: '2026-01-01T01:00:00Z', total: 56 }]
    const months = groupActivity(records, 'months', row => row.total, '2026-01-15')
    expect(months.map(p => p.value)).toEqual([0, 0, 0, 0, 56, 0])
  })

  it('suma movimientos del día y descarta operaciones fuera del rango', () => {
    const records = ['2026-04-01', '2026-04-02', '2026-04-02', '2026-04-09'].map(createdAt => ({ createdAt }))
    expect(groupActivity(records, '7', () => 1, '2026-04-08').map(p => p.value)).toEqual([2, 0, 0, 0, 0, 0, 0])
  })

  it('mantiene el total al agrupar categorías y separa combos del stock físico', () => {
    const categories = Array.from({ length: 7 }, (_, id) => ({ id, name: 'Grupo ' + id }))
    const products = categories.map(c => ({ category_id: c.id, stock: 3, cost_price: 2, is_kit: c.id === 0 }))
    for (const [metric, total] of [['units', 18], ['value', 36], ['products', 7]]) {
      const rows = stockGroups(products, categories, metric)
      expect(rows.length).toBe(5)
      expect(rows.reduce((sum, [, n]) => sum + n, 0)).toBe(total)
    }
  })
})

describe('Confirmaciones y transiciones de sesión', () => {
  const actions = { onClose: vi.fn(), onConfirm: vi.fn() }

  it('mantiene las confirmaciones cerradas sin mostrar datos de la cuenta', () => {
    expect(renderToStaticMarkup(<LogoutConfirmModal {...actions} open={false} />)).toBe('')
    expect(renderToStaticMarkup(<DiscardChangesModal {...actions} open={false} />)).toBe('')
    expect(renderToStaticMarkup(<AuthOverlay transition={null} />)).toBe('')
  })

  it('identifica al vendedor y advierte si quedan cambios sin guardar', () => {
    const user = { full_name: 'Andrea Torres', email: 'andrea@example.test', role: 'vendedor' }
    const html = renderToStaticMarkup(<LogoutConfirmModal {...actions} user={user} open hasUnsavedChanges />)
    expect(html).toContain('Vendedor')
    expect(html).toContain('Andrea Torres')
    expect(html).toContain('andrea@example.test')
    expect(html).toContain('cambios sin guardar')
    expect(html).toContain('aria-labelledby=')
    expect(html).toContain('aria-describedby=')
  })

  it('distingue seguir editando de descartar el formulario', () => {
    const html = renderToStaticMarkup(<DiscardChangesModal {...actions} title="¿Descartar la venta?" open />)
    expect(html).toContain('¿Descartar la venta?')
    expect(html).toContain('Seguir editando')
    expect(html).toContain('Salir sin guardar')
  })

  it.each([['login', 'Iniciando sesión'], ['logout', 'Cerrando sesión']])('anuncia el progreso de %s', (type, title) => {
    const html = renderToStaticMarkup(<AuthOverlay transition={{ type }} />)
    expect(html).toContain('role="status"')
    expect(html).toContain(title)
    expect(html).not.toContain('<button')
  })
})
