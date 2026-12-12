// También funciona si el navegador aún no ofrece AbortSignal.timeout.
export function requestSignal(ms = 10000) {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms)
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
}
