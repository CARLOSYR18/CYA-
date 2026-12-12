// Solo se conserva la fase de las dos consultas de acceso. No se guardan
// direcciones, cabeceras, datos de la cuenta ni contenido de la respuesta.
const requests = new WeakMap()

export function watchVerification(signal, retryViaApp = false) {
  const progress = { stage: 'preparing', retryViaApp, viaApp: false }
  requests.set(signal, progress)
  return progress
}

export async function verificationFetch(input, init) {
  const progress = requests.get(init?.signal)
  if (!progress) return fetch(input, init)
  let target = input
  if (progress.retryViaApp && init.method === 'GET' && typeof location !== 'undefined' &&
      location.protocol === 'https:' && location.hostname.endsWith('.vercel.app')) {
    const url = new URL(input)
    const project = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
    const match = url.pathname.match(/^\/rest\/v1\/(profiles|companies)$/)
    if (match && url.origin === project && url.hostname.endsWith('.supabase.co')) {
      target = '/erp-verificacion/' + match[1] + url.search
      progress.viaApp = true
    }
  }
  progress.stage = 'waiting'
  const response = await fetch(target, { ...init, credentials: 'omit', redirect: 'error', cache: 'no-store' })
  progress.stage = 'reading'
  if (progress.viaApp && response.ok && !response.headers.get('content-type')?.includes('json')) {
    throw new Error('La ruta de verificación no está disponible.')
  }
  return response
}
