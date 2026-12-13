import { erpTables, erpProcedures } from './erpTables'

// Solo se conserva la fase de las dos consultas de acceso. No se guardan
// direcciones, cabeceras, datos de la cuenta ni contenido de la respuesta.
const requests = new WeakMap()

export function watchVerification(signal, retryDirect = false) {
  const progress = { stage: 'preparing', retryDirect, viaApp: false }
  requests.set(signal, progress)
  return progress
}

function dataRoute(url, method) {
  if (!['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'].includes(method)) return null
  const match = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/)
  if (!match) return null
  const [, rpc, name] = match
  if (rpc ? method !== 'POST' || !erpProcedures.includes(name) : !erpTables.includes(name)) return null
  return '/erp-verificacion/' + (rpc || '') + name + url.search
}

// Supabase elimina la sesión local al terminar esta petición, incluso si falla
// la red. Devolver el error al SDK para que complete su limpieza y avise a las pestañas.
async function sendLogout(input, init) {
  const controller = new AbortController()
  let timer
  try {
    const response = await Promise.race([
      fetch(input, { ...init, signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store' }),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('El servidor no confirmó el cierre.'))
        }, 2000)
      }),
    ])
    if (response.headers.get('content-type')?.includes('text/html')) {
      throw new Error('El servicio de cierre no está disponible.')
    }
    return response
  } finally {
    clearTimeout(timer)
  }
}

export async function verificationFetch(input, init) {
  const progress = requests.get(init?.signal)
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, globalThis.location?.origin)
  const project = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const viaApp = globalThis.location?.protocol === 'https:' && location.hostname.endsWith('.vercel.app') &&
    url.origin === project && url.hostname.endsWith('.supabase.co')
  if (init?.method === 'POST' && url.origin === project && url.pathname === '/auth/v1/logout' && url.search === '?scope=local') {
    return sendLogout(viaApp ? '/erp-verificacion/logout' : input, init)
  }
  // Elegir una sola ruta antes de enviar. Solo la verificación de acceso puede
  // solicitar un segundo intento directo, nunca una escritura.
  const route = viaApp && !progress?.retryDirect ? dataRoute(url, init?.method) : null
  if (!progress && !route) return fetch(input, init)
  if (progress) {
    progress.viaApp = Boolean(route)
    progress.stage = 'waiting'
  }
  const response = await fetch(route || input, { ...init, credentials: 'omit', redirect: 'error', cache: 'no-store' })
  if (progress) progress.stage = 'reading'
  if (route && response.ok && response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('El servicio de datos no está disponible.')
  }
  return response
}
