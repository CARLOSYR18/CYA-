import { supabase } from './supabaseClient'
import { getAccountScope, requireCompany } from './companyContext'

// Una operación pendiente solo puede actualizar la pantalla de la cuenta que la inició.
export async function companyRpc(name, args) {
  const owner = getAccountScope()
  requireCompany(owner)
  const result = await supabase.rpc(name, args)
  requireCompany(owner)
  return result
}
