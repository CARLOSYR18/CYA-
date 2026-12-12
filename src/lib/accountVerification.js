import { supabase } from './supabaseClient'
import { getAccountScope } from './companyContext'

// La verificación no depende del logotipo, los QR ni la caché de la empresa.
async function readOnce(table, id) {
  const controller = new AbortController()
  let timer
  try {
    const query = supabase.from(table).select(table === 'companies' ? 'id,active' : '*')
      .eq('id', id).abortSignal(controller.signal).maybeSingle()
    // Un único reintento controlado, incluso cuando la versión del cliente ya reintenta.
    query.retry?.(false)
    return await Promise.race([
      query,
      new Promise(resolve => {
        timer = setTimeout(() => {
          resolve({ status: 408 })
          controller.abort()
        }, 10000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export class VerificationError extends Error {}

async function verify(table, id, isCurrent) {
  const profile = table === 'profiles'
  const subject = profile ? 'tu perfil' : 'tu empresa'
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!isCurrent()) return null
    const { data, error, status } = await readOnce(table, id)
    if (!isCurrent()) return null
    if (status === 0 || status === 408 || status >= 500) {
      if (!attempt) {
        await new Promise(resolve => setTimeout(resolve, 500))
        continue
      }
      if (status === 408) throw new VerificationError(`La consulta de ${subject} tardó demasiado. Vuelve a intentarlo.`)
      if (status === 0) throw new VerificationError(`No se pudo contactar con el servidor para verificar ${subject}. Revisa tu conexión y reintenta.`)
      throw new VerificationError(`El servidor no pudo verificar ${subject}. Vuelve a intentarlo en un momento (${status}).`)
    }
    if (status === 401) throw new VerificationError('No se pudo validar la sesión. Cierra sesión y vuelve a entrar.')
    if (status === 403) throw new VerificationError(`No tienes permiso para consultar ${subject}. Contacta al administrador.`)
    if (error) throw new VerificationError(`No se pudo consultar ${subject}. Si persiste, contacta a soporte (${status}).`)
    if (!data || data.id !== id) {
      throw new VerificationError(profile
        ? 'Tu perfil no está disponible. Pide al administrador que revise tu cuenta.'
        : 'Tu empresa no está disponible para esta cuenta. Pide al administrador que revise tu vinculación y el estado de la empresa.')
    }
    if (!profile && typeof data.active !== 'boolean') throw new VerificationError('No se pudo confirmar el estado de tu empresa.')
    return data
  }
}

export function verifyProfile(userId, isCurrent) {
  return verify('profiles', userId, isCurrent)
}

export async function verifyCompany(scope) {
  if (!scope.companyId) throw new VerificationError('No hay una empresa vinculada a esta cuenta.')
  return verify('companies', scope.companyId, () => scope === getAccountScope())
}
