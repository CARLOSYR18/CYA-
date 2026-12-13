import { supabase } from './supabaseClient'
import { executeCompanyWrite } from '../services/crudFactory'

export function companyRpc(name, args) {
  return executeCompanyWrite(supabase.rpc(name, args), { stock: name === 'adjust_product_stock' })
}
