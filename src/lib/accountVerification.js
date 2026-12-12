import { supabase } from './supabaseClient'
import { getAccountScope } from './companyContext'
import { watchVerification } from './verificationFetch'

// Los archivos de imagen pueden estar codificados en la misma fila.
const fields = {
  profiles: 'id,company_id,role,active,is_platform_admin,full_name',
  companies: 'id,active',
}

async function readOnce(table, id, timeout, retryViaApp) {
  const controller = new AbortController()
  const progress = watchVerification(controller.signal, retryViaApp)
  let timer
  try {
    const query = supabase.from(table).select(fields[table])
      .eq('id', id).abortSignal(controller.signal).maybeSingle()
    // Un único reintento controlado, incluso cuando la versión del cliente ya reintenta.
    query.retry?.(false)
    const result = await Promise.race([
      query,
      new Promise(resolve => {
        timer = setTimeout(() => {
          resolve({ status: 408 })
          controller.abort()
        }, timeout)
      }),
    ])
    return { ...result, stage: progress.stage, viaApp: progress.viaApp }
  } finally {
    clearTimeout(timer)
  }
}

export class VerificationError extends Error {}

async function verify(table, id, isCurrent) {
  const profile = table === 'profiles'
  const subject = profile ? 'tu perfil' : 'tu empresa'
  let retryViaApp = false
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!isCurrent()) return null
    const { data, error, status, stage, viaApp } = await readOnce(table, id, attempt ? 16000 : 10000, retryViaApp)
    if (!isCurrent()) return null
    if (status === 0 || status === 408 || status >= 500) {
      if (!attempt) {
        // Cambiar el recorrido solo si el navegador intentó la lectura y no pudo completarla.
        retryViaApp = stage !== 'preparing' && (status === 0 || status === 408)
        await new Promise(resolve => setTimeout(resolve, 500))
        continue
      }
      if (viaApp && (status === 0 || status === 408)) {
        throw new VerificationError(`No se pudo verificar ${subject} por ninguna de las dos rutas. Referencia ${profile ? 'P' : 'E'}-${stage === 'reading' ? '02' : '01'}.`)
      }
      if (status === 408) {
        if (stage === 'preparing') throw new VerificationError(`La app no llegó a enviar la consulta de ${subject}. Cierra las pestañas del ERP y vuelve a abrirlo.`)
        if (stage === 'reading') throw new VerificationError(`La descarga de ${subject} quedó incompleta. Vuelve a intentarlo.`)
        throw new VerificationError(`El servidor tardó demasiado en responder a la consulta de ${subject}. Prueba con otra red.`)
      }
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
