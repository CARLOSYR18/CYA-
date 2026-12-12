import { companyRpc } from '../lib/companyRpc'
import { createCrudService } from './crudFactory'
import { productsService } from './productsService'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'

const base = createCrudService('inventory_movements', { orderBy: 'created_at', ascending: false })

async function resolveCurrentUserId(explicitUserId) {
  if (explicitUserId) return explicitUserId
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const sessionPromise = supabase.auth.getSession()
    const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ data: { session: null } }), 1500))
    const { data: { session } } = await Promise.race([sessionPromise, timeoutPromise])
    return session?.user?.id || null
  } catch {
    return null
  }
}

export const inventoryMovementsService = {
  ...base,

  // type: 'entrada' | 'salida'
  async register({ product_id, type, quantity, reason, reference, user_id }) {
    const qty = Number(quantity)
    if (qty <= 0) throw new Error('La cantidad debe ser mayor a 0')

    if (isSupabaseConfigured && supabase) {
      const rpcPromise = companyRpc('create_movement_atomic', {
        p_product_id: product_id,
        p_type: type,
        p_quantity: qty,
        p_reason: reason || null,
        p_reference: reference || null,
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al registrar movimiento.')), 10000)
      )
      const { data, error } = await Promise.race([rpcPromise, timeoutPromise])
      if (error) throw new Error(error.message || 'No se pudo registrar el movimiento.')
      base.invalidate()
      productsService.invalidate()
      return data
    }

    const delta = type === 'entrada' ? qty : -qty
    const resolvedUserId = await resolveCurrentUserId(user_id)
    const payload = {
      product_id,
      type,
      quantity: qty,
      reason,
      reference: reference || null,
      ...(resolvedUserId ? { user_id: resolvedUserId } : {}),
    }
    const movement = await base.create(payload)
    await productsService.adjustStock(product_id, delta)
    return movement
  },

  // Registra el movimiento inicial al crear un producto sin volver a sumar stock
  async recordInitialStock({ product_id, quantity, reason = 'Stock inicial al registrar producto', reference = null, user_id = null }) {
    if (!product_id || Number(quantity) <= 0) return null
    if (isSupabaseConfigured && supabase) {
      return this.register({ product_id, type: 'entrada', quantity: Number(quantity), reason, reference, user_id })
    }
    const resolvedUserId = await resolveCurrentUserId(user_id)
    return base.create({
      product_id,
      type: 'entrada',
      quantity: Number(quantity),
      reason,
      reference,
      ...(resolvedUserId ? { user_id: resolvedUserId } : {}),
    })
  },

  // Borra el movimiento Y revierte su efecto sobre el stock.
  async remove(movement) {
    if (isSupabaseConfigured && supabase) {
      const rpcPromise = companyRpc('delete_movement_atomic', {
        p_movement_id: movement.id,
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al eliminar movimiento.')), 10000)
      )
      const { error } = await Promise.race([rpcPromise, timeoutPromise])
      if (error) throw new Error(error.message || 'No se pudo eliminar el movimiento.')
      base.invalidate()
      productsService.invalidate()
      return
    }

    const delta = movement.type === 'entrada' ? -movement.quantity : movement.quantity
    await productsService.adjustStock(movement.product_id, delta)
    await base.remove(movement.id)
  },

  // Edita un movimiento existente.
  async update(original, changes) {
    const updated = { ...original, ...changes }
    const qty = Number(updated.quantity)
    if (qty <= 0) throw new Error('La cantidad debe ser mayor a 0')

    if (isSupabaseConfigured && supabase) {
      const rpcPromise = companyRpc('update_movement_atomic', {
        p_movement_id: original.id,
        p_product_id: updated.product_id,
        p_type: updated.type,
        p_quantity: qty,
        p_reason: updated.reason || null,
        p_reference: updated.reference || null,
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al actualizar movimiento.')), 10000)
      )
      const { data, error } = await Promise.race([rpcPromise, timeoutPromise])
      if (error) throw new Error(error.message || 'No se pudo actualizar el movimiento.')
      base.invalidate()
      productsService.invalidate()
      return data
    }

    const oldDelta = original.type === 'entrada' ? -original.quantity : original.quantity
    await productsService.adjustStock(original.product_id, oldDelta) // revierte lo viejo

    const newDelta = updated.type === 'entrada' ? qty : -qty
    await productsService.adjustStock(updated.product_id, newDelta) // aplica lo nuevo

    return base.update(original.id, {
      product_id: updated.product_id,
      type: updated.type,
      quantity: qty,
      reason: updated.reason,
      reference: updated.reference || null,
    })
  },
}
