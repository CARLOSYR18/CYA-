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
    if (quantity <= 0) throw new Error('La cantidad debe ser mayor a 0')
    const delta = type === 'entrada' ? quantity : -quantity
    const resolvedUserId = await resolveCurrentUserId(user_id)
    const payload = {
      product_id,
      type,
      quantity,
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
    const delta = movement.type === 'entrada' ? -movement.quantity : movement.quantity
    await productsService.adjustStock(movement.product_id, delta)
    await base.remove(movement.id)
  },

  // Edita un movimiento existente. Revierte el efecto viejo (en el producto
  // viejo) y aplica el efecto nuevo (en el producto nuevo, que puede ser el
  // mismo u otro), para que el stock quede siempre correcto.
  async update(original, changes) {
    const updated = { ...original, ...changes }
    if (updated.quantity <= 0) throw new Error('La cantidad debe ser mayor a 0')

    const oldDelta = original.type === 'entrada' ? -original.quantity : original.quantity
    await productsService.adjustStock(original.product_id, oldDelta) // revierte lo viejo

    const newDelta = updated.type === 'entrada' ? updated.quantity : -updated.quantity
    await productsService.adjustStock(updated.product_id, newDelta) // aplica lo nuevo

    return base.update(original.id, {
      product_id: updated.product_id,
      type: updated.type,
      quantity: updated.quantity,
      reason: updated.reason,
      reference: updated.reference || null,
    })
  },
}
