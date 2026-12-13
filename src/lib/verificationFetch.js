import { erpTables, erpProcedures } from './erpTables'

// Solo se conserva la fase de las dos consultas de acceso. No se guardan
// direcciones, cabeceras, datos de la cuenta ni contenido de la respuesta.
const requests = new WeakMap()

export function watchVerification(signal, retryDirect = false) {
  const progress = { stage: 'preparing', retryDirect, viaApp: false }
  requests.set(signal, progress)
  return progress
}

function dataRoute(input, method) {
  if (!['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'].includes(method)) return null
  if (typeof location === 'undefined' || location.protocol !== 'https:' ||
      !location.hostname.endsWith('.vercel.app')) return null
  const project = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.origin)
  if (url.origin !== project || !url.hostname.endsWith('.supabase.co')) return null
  const match = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/)
  if (!match) return null
  const [, rpc, name] = match
  if (rpc ? method !== 'POST' || !erpProcedures.includes(name) : !erpTables.includes(name)) return null
  return '/erp-verificacion/' + (rpc || '') + name + url.search
}

export async function verificationFetch(input, init) {
  const progress = requests.get(init?.signal)
  // Elegir una sola ruta antes de enviar. Solo la verificación de acceso puede
  // solicitar un segundo intento directo, nunca una escritura.
  const route = progress?.retryDirect ? null : dataRoute(input, init?.method)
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
