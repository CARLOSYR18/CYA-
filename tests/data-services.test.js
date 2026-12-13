import { processStockCommand } from '../src/lib/stockFlow'
import { companySettingsService } from '../src/services/companySettingsService'
import { paymentMethodsService } from '../src/services/paymentMethodsService'
import { usersService } from '../src/services/usersService'
import { closeShift, getShiftStatus } from '../src/lib/cashShift'
import { isNotificationRead, markNotificationAsRead } from '../src/lib/notifications'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { clientsService } from '../src/services/clientsService'
import { quotesService } from '../src/services/quotesService'
import { salesService } from '../src/services/salesService'
import { invalidateCache } from '../src/services/crudFactory'
import { readContactNotes, saveContact } from '../src/utils/contactDetails'
import { localDb } from '../src/lib/localDb'

const http = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/supabaseClient', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  const { verificationFetch } = await import('../src/lib/verificationFetch')
  return {
    isSupabaseConfigured: true,
    supabase: createClient('https://erp-test.supabase.co', 'test', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: verificationFetch },
    }),
  }
})
import { getAccountScope, setAccountScope } from '../src/lib/companyContext'
import { verifyCompany, verifyProfile } from '../src/lib/accountVerification'
import { verificationFetch } from '../src/lib/verificationFetch'

function response(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

const customer = { id: 'c1', name: 'Tienda', ruc: '12345678', phone: '123456789' }
const missingNotes = () => response({ code: 'PGRST204', message: "Could not find the 'notes' column of 'clients' in the schema cache" }, 400)

beforeEach(() => {
  setAccountScope({ id: 'u1', company_id: 'company1' })
  invalidateCache()
  http.mockReset()
  vi.stubGlobal('fetch', http)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Verificación en Vercel', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://erp-test.supabase.co')
    vi.stubGlobal('location', new URL('https://erp-test.vercel.app/acceso'))
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it.each(['profiles', 'companies'])('verifica %s desde el ERP primero y conserva los filtros en el reintento directo', async table => {
    const profile = table === 'profiles'
    const row = { id: profile ? 'u1' : 'company1', active: true }
    http.mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(response([row]))
    const result = profile ? verifyProfile('u1', () => true) : verifyCompany(getAccountScope())
    await vi.advanceTimersByTimeAsync(10500)
    expect(await result).toEqual(row)
    const [first, options] = http.mock.calls[0]
    const second = new URL(http.mock.calls[1][0])
    expect(second.origin).toBe('https://erp-test.supabase.co')
    expect(first).toBe('/erp-verificacion/' + table + second.search)
    expect(options).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error' })
    const { config } = await import('../vercel.js')
    expect(config.rewrites.find(route => route.source === first.split('?')[0])?.destination)
      .toBe(second.origin + second.pathname)
  })

  it.each(['sales', 'products', 'categories', 'clients', 'inventory_movements', 'quotes', 'purchases', 'suppliers', 'plan_requests', 'assistant_usage'])('carga %s sin esperar un fallo de conexión directa', async table => {
    const { createCrudService } = await import('../src/services/crudFactory')
    const { config } = await import('../vercel.js')
    const items = [{ id: 'registro-1', company_id: 'company1' }]
    http.mockResolvedValueOnce(response(items, 206, { 'content-range': '0-0/1' }))
    expect(await createCrudService(table).list({ forceRefresh: true })).toEqual(items)
    expect(http).toHaveBeenCalledTimes(1)
    const [path, options] = http.mock.calls[0]
    const target = new URL(path, location.origin)
    expect(target.origin).toBe(location.origin)
    expect(target.searchParams.get('company_id')).toBe('eq.company1')
    expect(target.searchParams.get('limit')).toBe('1000')
    expect(options).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit' })
    expect(config.rewrites.find(rule => rule.source === target.pathname)?.destination)
      .toBe('https://erp-test.supabase.co/rest/v1/' + table)
  })

  it.each([
    ['POST', 'rest/v1/rpc/unknown'], ['PATCH', 'rest/v1/unknown'],
    ['POST', 'auth/v1/logout?scope=global'], ['POST', 'auth/v1/logout?scope=others'],
    ['POST', 'auth/v1/token?grant_type=password'],
    ['GET', 'rest/v1/rpc/create_sale_atomic'], ['GET', 'auth/v1/user'], ['GET', 'storage/v1/object/logo'],
  ])('deja intacta una solicitud %s a %s', async (method, path) => {
    const target = 'https://erp-test.supabase.co/' + path
    http.mockResolvedValueOnce(response({}))
    await verificationFetch(target, { method })
    expect(http).toHaveBeenCalledTimes(1)
    expect(http).toHaveBeenCalledWith(target, { method })
  })

  it.each(['ok', 'sin respuesta', 'sin conexión', 'página HTML'])('limpia la sesión del SDK al cerrar con resultado %s', async mode => {
    const { supabase } = await import('../src/lib/supabaseClient')
    const { config } = await import('../vercel.js')
    http.mockResolvedValueOnce(response({
      user: { id: 'u1' }, expires_in: 3600, token_type: 'bearer',
      access_token: 'local-fixture', refresh_token: 'local-refresh',
    }))
    const { error } = await supabase.auth.signInWithPassword({ email: 'demo@example.test', password: 'local-only' })
    expect(error).toBeNull()
    http.mockReset()
    if (mode === 'sin respuesta') http.mockImplementationOnce(() => new Promise(() => {}))
    if (mode === 'sin conexión') http.mockRejectedValueOnce(new TypeError('Load failed'))
    if (mode === 'página HTML') http.mockResolvedValueOnce(new Response('<html/>', { headers: { 'content-type': 'text/html' } }))
    if (mode === 'ok') http.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const closing = supabase.auth.signOut({ scope: 'local' })
    await vi.advanceTimersByTimeAsync(2100)
    expect(Boolean((await closing).error)).toBe(mode !== 'ok')
    expect((await supabase.auth.getSession()).data.session).toBeNull()
    expect(http).toHaveBeenCalledTimes(1)
    const [path, options] = http.mock.calls[0]
    expect(path).toBe('/erp-verificacion/logout')
    expect(config.rewrites.find(rule => rule.source === path)?.destination)
      .toBe('https://erp-test.supabase.co/auth/v1/logout?scope=local')
    expect(options).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error' })
    expect(options.signal.aborted).toBe(mode === 'sin respuesta')
  })


  it.each([
    'create_sale_atomic', 'void_sale_atomic', 'create_purchase_atomic', 'receive_purchase_atomic',
    'create_movement_atomic', 'update_movement_atomic', 'delete_movement_atomic', 'adjust_product_stock',
    'create_company', 'check_email_registered', 'add_user_to_my_company', 'remove_user_from_my_company',
  ])('envía la función %s una sola vez a través del ERP', async name => {
    const { supabase } = await import('../src/lib/supabaseClient')
    const { config } = await import('../vercel.js')
    const args = { p_id: 'registro' }
    http.mockResolvedValueOnce(response({ id: 'registro' }))
    expect((await supabase.rpc(name, args)).error).toBeNull()
    expect(http).toHaveBeenCalledTimes(1)
    const [path, options] = http.mock.calls[0]
    expect(path).toBe('/erp-verificacion/rpc/' + name)
    expect(options).toMatchObject({ method: 'POST', body: JSON.stringify(args), redirect: 'error', cache: 'no-store' })
    expect(config.rewrites.find(rule => rule.source === path)?.destination)
      .toBe('https://erp-test.supabase.co/rest/v1/rpc/' + name)
  })

  const items = [{ product_id: 'prod', quantity: 2, unit_price: 60 }]
  const sale = () => salesService.create({ client_id: 'c1', items, idempotency_key: 'venta-unica' })

  it('emite una cotización con la empresa activa y conserva los filtros al editar y eliminar', async () => {
    const quote = { id: 'q1', company_id: 'company1', total: 120 }
    http.mockImplementation(async () => response(quote))
    expect(await quotesService.createQuote({ items })).toEqual(quote)
    await quotesService.update('q1', { notes: 'Actualizada' })
    await quotesService.remove('q1')
    expect(http.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'PATCH', 'DELETE'])
    const [path, options] = http.mock.calls[0]
    expect(path).toBe('/erp-verificacion/quotes?select=*')
    expect(JSON.parse(options.body)).toMatchObject({ company_id: 'company1', total: 120, items })
    expect(new Headers(options.headers).get('prefer')).toContain('return=representation')
    for (const [url] of http.mock.calls.slice(1)) {
      const target = new URL(url, location.origin)
      expect(target.pathname).toBe('/erp-verificacion/quotes')
      expect(target.searchParams.get('company_id')).toBe('eq.company1')
      expect(target.searchParams.get('id')).toBe('eq.q1')
    }
  })

  it('espera una venta de más de diez segundos sin perder su identificador', async () => {
    http.mockImplementationOnce(() => new Promise(resolve =>
      setTimeout(() => resolve(response({ id: 's1', total: 120 })), 12000)))
    const result = sale()
    await vi.advanceTimersByTimeAsync(12000)
    expect(await result).toMatchObject({ id: 's1', total: 120 })
    expect(http).toHaveBeenCalledTimes(1)
    expect(JSON.parse(http.mock.calls[0][1].body)).toMatchObject({ p_items: items, p_idempotency_key: 'venta-unica' })
  })

  it('cancela el envío al vencer el plazo y pide verificar antes de repetir', async () => {
    http.mockImplementationOnce(() => new Promise(() => {}))
    const check = expect(sale()).rejects.toThrow(/antes de repetirla/)
    await vi.advanceTimersByTimeAsync(26000)
    await check
    expect(http).toHaveBeenCalledTimes(1)
    expect(http.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it.each([
    () => Promise.reject(new DOMException('Fetch is aborted', 'AbortError')),
    () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
    () => response(null),
    () => response({ message: 'Gateway timeout' }, 504),
  ])('no confirma ni reenvía una escritura con respuesta incierta', async reply => {
    http.mockImplementationOnce(async () => reply())
    await expect(quotesService.createQuote({ items })).rejects.toThrow(/antes de repetirla/)
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('conserva el rechazo de la base sin reenviar la venta', async () => {
    http.mockResolvedValueOnce(response({ message: 'Stock insuficiente' }, 400))
    await expect(sale()).rejects.toThrow('Stock insuficiente')
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('descarta la respuesta de una venta si se cambia de empresa durante el envío', async () => {
    http.mockImplementationOnce(async () => {
      setAccountScope({ id: 'u2', company_id: 'company2' })
      return response({ id: 's1' })
    })
    await expect(sale()).rejects.toThrow(/empresa activa/)
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('no vuelve a consultar si Supabase deniega el acceso', async () => {
    http.mockResolvedValueOnce(response({ message: 'denied' }, 403))
    await expect(verifyProfile('u1', () => true)).rejects.toThrow(/permiso/)
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('no envía el reintento si cambió la cuenta', async () => {
    http.mockRejectedValueOnce(new TypeError('Load failed'))
    const result = verifyCompany(getAccountScope())
    await vi.advanceTimersByTimeAsync(250)
    setAccountScope({ id: 'u2', company_id: 'company2' })
    await vi.advanceTimersByTimeAsync(500)
    expect(await result).toBeNull()
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('rechaza el HTML de una versión sin ruta alternativa', async () => {
    http.mockResolvedValueOnce(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }))
      .mockRejectedValueOnce(new TypeError('Load failed'))
    const result = expect(verifyProfile('u1', () => true)).rejects.toThrow('P-01')
    await vi.advanceTimersByTimeAsync(500)
    await result
  })
})

describe('Servicios con respuestas simuladas de Supabase', () => {
  it('obtiene la ficha del cliente para edición', async () => {
    http.mockResolvedValue(response([customer]))
    expect(await clientsService.get('c1')).toEqual(customer)
    const url = new URL(http.mock.calls[0][0])
    expect(url.searchParams.get('id')).toBe('eq.c1')
    expect(url.searchParams.get('company_id')).toBe('eq.company1')
  })

  it('recorre las páginas aun cuando el servidor limita cada respuesta', async () => {
    http.mockResolvedValueOnce(response([customer, { id: 'c2' }], 206, { 'content-range': '0-1/3' }))
      .mockResolvedValueOnce(response([{ id: 'c3' }]))
    const results = await clientsService.list()
    expect(results.map(row => row.id)).toEqual(['c1', 'c2', 'c3'])
    const next = new URL(http.mock.calls[1][0])
    expect(next.searchParams.get('offset')).toBe('2')
    expect(next.searchParams.get('order')).toBe('name.asc,id.asc')
  })

  it('vacía la caché al eliminarse el último registro', async () => {
    http.mockResolvedValueOnce(response([customer])).mockResolvedValueOnce(response([]))
    await clientsService.list()
    expect(clientsService.getCached('company1')).toEqual([customer])
    expect(await clientsService.list({ forceRefresh: true })).toEqual([])
    expect(clientsService.getCached('company1')).toBeNull()
  })

  it('no confunde una consulta fallida con un directorio vacío al crear clientes', async () => {
    http.mockResolvedValue(response({ message: 'Error de lectura' }, 400))
    await expect(clientsService.findOrCreateByName('Tienda')).rejects.toThrow('Error de lectura')
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('no descarta notas sin consentimiento ni escribe en la demo si el servidor falla', async () => {
    const write = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: write })
    http.mockResolvedValueOnce(missingNotes())
    const confirm = vi.fn(() => false)
    await expect(saveContact(clientsService, null, { ...customer, notes: 'Crédito' }, confirm)).rejects.toThrow('No se guardaron')
    expect(confirm).toHaveBeenCalledOnce()
    expect(http).toHaveBeenCalledOnce()
    expect(write).not.toHaveBeenCalled()
  })

  it('permite guardar solo los datos básicos si se acepta y faltan las columnas', async () => {
    http.mockResolvedValueOnce(missingNotes()).mockResolvedValueOnce(response(customer))
    expect(await saveContact(clientsService, null, { ...customer, notes: 'Crédito' }, () => true)).toEqual(customer)
    const data = JSON.parse(http.mock.calls[1][1].body)
    expect(data.company_id).toBe('company1')
    expect(data).not.toHaveProperty('notes')
  })

  it('no informa éxito si el servidor no confirma la eliminación', async () => {
    http.mockResolvedValueOnce(response(null))
    await expect(clientsService.remove('c1')).rejects.toThrow('no confirmó')
  })

  it('reasigna una venta mediante client_id sin inventar columnas en ventas', async () => {
    http.mockResolvedValueOnce(response([customer])).mockResolvedValueOnce(response({ id: 's1', client_id: 'c1' }))
    await salesService.correct('s1', { client_name: customer.name, client_phone: customer.phone })
    expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ client_id: 'c1' })
  })

  it('distingue clientes homónimos con documentos diferentes', async () => {
    http.mockResolvedValueOnce(response([customer])).mockResolvedValueOnce(response({ id: 'c2' }))
    expect(await clientsService.findOrCreateByName(customer.name, '', '87654321')).toEqual({ id: 'c2' })
  })
})

describe('Persistencia de contactos y datos locales', () => {
  beforeEach(() => setAccountScope(null))
  it('separa las etiquetas comerciales del texto escrito a mano', () => {
    const parsed = readContactNotes('[Tipo: DISTRIBUIDOR] - [Moneda: USD] - [Límite: S/ 200] - Entrega - martes')
    expect(parsed).toEqual({ fields: { Tipo: 'DISTRIBUIDOR', Moneda: 'USD', Límite: 'S/ 200' }, limit: '200', notes: 'Entrega - martes' })
    expect(readContactNotes('[Tipo: Persona Natural] | [Segmento: VIP] | Contactar por correo').notes).toBe('Contactar por correo')
  })

  it.each([[[]], [[{ sku: 'LAP-001', name: 'Laptop' }]]])('conserva el historial aunque cambie el catálogo %j', (products) => {
    const state = { products, sales: [{ id: 's1' }] }
    const write = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(state), setItem: write })
    expect(localDb.getTable('sales')).toEqual(state.sales)
    expect(write).not.toHaveBeenCalled()
  })

  it('no sobrescribe una copia local dañada', () => {
    const write = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => '{', setItem: write })
    expect(() => localDb.getTable('products')).toThrow('Se conservó')
    expect(write).not.toHaveBeenCalled()
  })
})

describe('Cambios de cuenta y empresa', () => {
  const accountB = { id: 'u2', company_id: 'company2' }

  beforeEach(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      const storage = new Map()
      vi.stubGlobal(name, {
        get length() { return storage.size },
        key: i => Array.from(storage.keys())[i],
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      })
    }
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    vi.stubGlobal('CustomEvent', class {})
  })

  it('espera una empresa confirmada antes de consultar o vender', async () => {
    await expect(clientsService.list({ companyId: 'company2' })).rejects.toThrow(/empresa/)
    for (const profile of [null, { id: 'u1' }, { ...accountB, active: false }, { ...accountB, is_platform_admin: true }]) {
      setAccountScope(profile)
      await expect(clientsService.list()).rejects.toThrow(/empresa/)
      await expect(salesService.create({ client_id: 'c1', items: [{}] })).rejects.toThrow(/empresa/)
    }
    expect(http).not.toHaveBeenCalled()
  })

  it('verifica la empresa sin descargar fotos ni depender de la configuración local', async () => {
    vi.stubGlobal('AbortSignal', {})
    vi.stubGlobal('structuredClone', undefined)
    const company = { id: 'company1', active: true }
    http.mockResolvedValueOnce(response([{ id: 'u1', company_id: 'company1' }]))
      .mockResolvedValueOnce(response([company]))
      .mockResolvedValueOnce(response([{ ...company, name: 'Tienda' }]))
    expect(await verifyProfile('u1', () => true)).toMatchObject({ id: 'u1' })
    const profileRequest = new URL(http.mock.calls[0][0])
    expect(profileRequest.searchParams.get('select')).toBe('id,company_id,role,active,is_platform_admin,full_name')
    expect(profileRequest.searchParams.get('id')).toBe('eq.u1')
    expect(await verifyCompany(getAccountScope())).toEqual(company)
    const request = new URL(http.mock.calls[1][0])
    expect(request.searchParams.get('select')).toBe('id,active')
    expect(request.searchParams.get('id')).toBe('eq.company1')
    expect(companySettingsService.getCached()).toBeNull()
    const results = await Promise.all([companySettingsService.get(), companySettingsService.get()])
    expect(results.map(row => row.name)).toEqual(['Tienda', 'Tienda'])
    expect(http).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['esperando respuesta', () => new Promise(() => {}), /responder.*perfil/],
    ['descargando datos', () => new Response(new ReadableStream()), /descarga.*perfil/],
  ])('distingue una consulta de perfil detenida %s', async (_, fetchResponse, message) => {
    vi.useFakeTimers()
    try {
      http.mockImplementation(fetchResponse)
      const failure = expect(verifyProfile('u1', () => true)).rejects.toThrow(message)
      await vi.advanceTimersByTimeAsync(26500)
      await failure
      expect(http).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('acepta una respuesta móvil lenta en el segundo intento sin volver a pedir la imagen', async () => {
    vi.useFakeTimers()
    try {
      http.mockImplementationOnce(() => new Promise(() => {}))
        .mockImplementationOnce(() => new Promise(resolve => setTimeout(() => {
          resolve(response([{ id: 'u1', company_id: 'company1', active: true }]))
        }, 12000)))
      const result = verifyProfile('u1', () => true)
      await vi.advanceTimersByTimeAsync(22500)
      expect(await result).toMatchObject({ id: 'u1', active: true })
      expect(http).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('recupera una verificación que excedió el tiempo incluso si el transporte no responde al aborto', async () => {
    vi.useFakeTimers()
    try {
      http.mockImplementationOnce(() => new Promise(() => {}))
        .mockResolvedValueOnce(response([{ id: 'company1', active: true }]))
      const result = verifyCompany(getAccountScope())
      await vi.advanceTimersByTimeAsync(10500)
      expect(await result).toMatchObject({ id: 'company1', active: true })
      expect(http).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    [[], 200, /vinculación/],
    [[{ id: 'company2', active: true }], 200, /vinculación/],
    [[{ id: 'company1' }], 200, /estado/],
    [{ message: 'denied' }, 403, /permiso/],
    [{ message: 'expired' }, 401, /sesión/],
  ])('bloquea respuestas no confirmadas sin atribuirlas a internet (%j)', async (rows, status, message) => {
    companySettingsService.setCached({ id: 'company1', active: true })
    http.mockResolvedValueOnce(response(rows, status))
    await expect(verifyCompany(getAccountScope())).rejects.toThrow(message)
    expect(http).toHaveBeenCalledTimes(1)
  })

  it('descarta la verificación anterior si el usuario cambia mientras se consulta la empresa', async () => {
    let finish
    http.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const result = verifyCompany(getAccountScope())
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    setAccountScope(accountB)
    finish(response([{ id: 'company1', active: true }]))
    expect(await result).toBeNull()
  })

  it('descarta una lista tardía y mantiene el directorio de la cuenta nueva', async () => {
    let finish
    http.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const first = clientsService.list()
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    setAccountScope(accountB)
    const second = { id: 'c2', name: 'Local B', company_id: 'company2' }
    http.mockResolvedValueOnce(response([second]))
    expect(await clientsService.list()).toEqual([second])
    finish(response([customer]))
    await expect(first).rejects.toThrow(/empresa/)
    expect(clientsService.getCached()).toEqual([second])
    expect(clientsService.getCached('company1')).toBeNull()
  })

  it('ignora los datos de cobro de una empresa que terminó de cargar tarde', async () => {
    let finish
    http.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = companySettingsService.get()
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    setAccountScope(accountB)
    finish(response([{ id: 'company1', yape_qr: 'qr-a' }]))
    expect(await pending).toBeNull()
    expect(companySettingsService.getCached()).toBeNull()
    expect(paymentMethodsService.get().yape.qr_image).toBe('')
  })

  it('separa los QR y la caja por empresa y los avisos leídos por usuario', () => {
    paymentMethodsService.hydrateFromCompany({ id: 'company1', yape_qr: 'qr-a' })
    expect(paymentMethodsService.get().yape.qr_image).toBe('qr-a')
    closeShift('2026-12-12')
    markNotificationAsRead('aviso', 'company1')
    expect(isNotificationRead('aviso', 'company1')).toBe(true)
    setAccountScope({ id: 'u3', company_id: 'company1' })
    expect(isNotificationRead('aviso', 'company1')).toBe(false)
    expect(getShiftStatus('2026-12-12').isClosed).toBe(true)
    setAccountScope(accountB)
    expect(getShiftStatus('2026-12-12').isClosed).toBe(false)
    paymentMethodsService.hydrateFromCompany({ id: 'company1', yape_qr: 'qr-a' })
    expect(paymentMethodsService.get().yape.qr_image).toBe('')
  })

  it('consulta colaboradores sin realizar escrituras ni modificar perfiles', async () => {
    const person = { id: 'u1', company_id: 'company1', full_name: 'Ana' }
    http.mockResolvedValueOnce(response([person]))
    expect(await usersService.list()).toEqual([person])
    expect(http).toHaveBeenCalledOnce()
    expect(http.mock.calls[0][1].method).toBe('GET')
    expect(new URL(http.mock.calls[0][0]).searchParams.get('company_id')).toBe('eq.company1')
  })

  it('incluye la empresa en ediciones y eliminaciones', async () => {
    http.mockResolvedValueOnce(response(customer)).mockResolvedValueOnce(response({ id: 'c1' }))
    await clientsService.update('c1', { name: 'Local' })
    await clientsService.remove('c1')
    expect(http).toHaveBeenCalledTimes(2)
    for (const [url] of http.mock.calls) expect(new URL(url).searchParams.get('company_id')).toBe('eq.company1')
  })

  it('mantiene separados los productos de la demo local', () => {
    const a = localDb.insert('products', { name: 'A' })
    setAccountScope(accountB)
    const b = localDb.insert('products', { name: 'B' })
    expect(localDb.getTable('products')).toEqual([b])
    setAccountScope({ id: 'u1', company_id: 'company1' })
    expect(localDb.getTable('products')).toEqual([a])
  })

  it('completa la reposición del asistente con el catálogo de la cuenta activa', async () => {
    const product = { id: 'p1', company_id: 'company1', name: 'Monitor', stock: 3 }
    http.mockResolvedValueOnce(response([product]))
      .mockResolvedValueOnce(response({ id: 'm1' }))
      .mockResolvedValueOnce(response([{ ...product, stock: 5 }]))
    const result = await processStockCommand('2', { step: 'awaiting_quantity', pendingProductId: 'p1' })
    expect(result.completed).toBe(true)
    expect(result.productId).toBe('p1')
    expect(new URL(http.mock.calls[2][0]).searchParams.get('company_id')).toBe('eq.company1')
  })
})
