import { companyRpc } from '../lib/companyRpc'
import { createCrudService } from './crudFactory'
import { inventoryMovementsService } from './inventoryMovementsService'
import { productsService } from './productsService'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'

const base = createCrudService('purchases', { orderBy: 'created_at', ascending: false })

export const purchasesService = {
  ...base,

  purchaseTotal(purchase) {
    return purchase.items.reduce((sum, it) => sum + it.quantity * it.unit_cost, 0)
  },

  // items: [{ product_id, quantity, unit_cost }]
  async create({ supplier_id, user_id, status, items, notes }) {
    if (!items?.length) throw new Error('La compra necesita al menos un producto')

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await companyRpc('create_purchase_atomic', {
        p_supplier_id: supplier_id || null,
        p_status: status || 'pendiente',
        p_items: items,
        p_notes: notes || null,
      })
      if (error) throw new Error(error.message || 'No se pudo registrar la compra.')
      base.invalidate()
      productsService.invalidate()
      inventoryMovementsService.invalidate()
      return data
    }

    const purchase = await base.create({ supplier_id, user_id, status: status || 'pendiente', items, notes })
    if (purchase.status === 'recibido') {
      await this._receiveStock(purchase)
    }
    return purchase
  },

  // Moves a pending purchase to "recibido" and enters stock for each item.
  async markReceived(purchase) {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await companyRpc('receive_purchase_atomic', {
        p_purchase_id: purchase.id,
      })
      if (error) throw new Error(error.message || 'No se pudo recibir la compra.')
      base.invalidate()
      productsService.invalidate()
      inventoryMovementsService.invalidate()
      return data
    }

    if (purchase.status === 'recibido') return purchase
    const updated = await base.update(purchase.id, { status: 'recibido' })
    await this._receiveStock(purchase)
    return updated
  },

  async _receiveStock(purchase) {
    for (const item of purchase.items) {
      await inventoryMovementsService.register({
        product_id: item.product_id,
        type: 'entrada',
        quantity: item.quantity,
        reason: 'Compra a proveedor',
        reference: purchase.id,
        user_id: purchase.user_id || null,
      })
    }
  },
}
