// El perfil confirmado es la única fuente de la empresa activa. Cada cambio
// invalida la referencia que conservan las solicitudes de la cuenta anterior.
let scope = Object.freeze({ userId: null, companyId: null })

export function setAccountScope(profile) {
  const userId = profile?.id || null
  const companyId = userId && profile.active !== false && !profile.is_platform_admin
    ? profile.company_id || null : null
  if (scope.userId !== userId || scope.companyId !== companyId) {
    scope = Object.freeze({ userId, companyId })
  }
  return scope
}

export const getAccountScope = () => scope
export const getSynchronousCompanyId = () => scope.companyId
export const getCurrentCompanyId = async () => scope.companyId

export function requireCompany(expected = scope) {
  if (expected !== scope || !scope.companyId) {
    throw new Error('La empresa activa cambió o no está disponible. Vuelve a cargar la pantalla.')
  }
  return scope.companyId
}

export function companyKey(key) {
  return key + ':' + requireCompany()
}

export function userKey(key) {
  return companyKey(key) + ':' + scope.userId
}

export function personalKey(key) {
  return key + ':' + (scope.companyId || 'platform') + ':' + (scope.userId || 'guest')
}
