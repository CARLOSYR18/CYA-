import { erpTables } from './erpTables'

// Solo se conserva la fase de las dos consultas de acceso. No se guardan
// direcciones, cabeceras, datos de la cuenta ni contenido de la respuesta.
const requests = new WeakMap()

export function watchVerification(signal, retryDirect = false) {
  const progress = { stage: 'preparing', retryDirect, viaApp: false }
  requests.set(signal, progress)
  return progress
}

function readRoute(input, method) {
  if (method !== 'GET' && method !== 'HEAD') return null
  if (typeof location === 'undefined' || location.protocol !== 'https:' ||
      !location.hostname.endsWith('.vercel.app')) return null
  const project = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.origin)
  if (url.origin !== project || !url.hostname.endsWith('.supabase.co')) return null
  const table = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1]
  if (!erpTables.includes(table)) return null
  return '/erp-verificacion/' + table + url.search
}

export async function verificationFetch(input, init) {
  const progress = requests.get(init?.signal)
  // En Vercel, consultar desde el mismo dominio sin esperar dos timeouts en el móvil.
  // No redirigir la autenticación, los archivos ni las operaciones que modifican datos.
  const route = progress?.retryDirect ? null : readRoute(input, init?.method)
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
