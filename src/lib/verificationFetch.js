// Solo se conserva la fase de las dos consultas de acceso. No se guardan
// direcciones, cabeceras, datos de la cuenta ni contenido de la respuesta.
const requests = new WeakMap()

export function watchVerification(signal) {
  const progress = { stage: 'preparing' }
  requests.set(signal, progress)
  return progress
}

export async function verificationFetch(input, init) {
  const progress = requests.get(init?.signal)
  if (!progress) return fetch(input, init)
  progress.stage = 'waiting'
  const response = await fetch(input, init)
  progress.stage = 'reading'
  return response
}
