import { getAccountScope, requireCompany } from '../lib/companyContext'
import { companyRpc } from '../lib/companyRpc'
import { createCrudService } from './crudFactory'
import { inventoryMovementsService } from './inventoryMovementsService'
import { clientsService } from './clientsService'
import { productsService } from './productsService'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'

const base = createCrudService('sales', { orderBy: 'created_at', ascending: false })

export const salesService = {
  ...base,

  subtotal(sale) {
    if (!sale?.items || !Array.isArray(sale.items)) return Number(sale?.subtotal) || 0
    return sale.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 1) * (Number(it.unit_price ?? it.price) || 0),
      0
    )
  },

  saleTotal(sale) {
    const subtotal = this.subtotal(sale)
    const discount = Number(sale?.discount || 0)
    const computed = Math.max(subtotal - discount, 0)
    const stored = sale?.total != null && !isNaN(Number(sale.total)) ? Number(sale.total) : null
    if (stored != null && (stored > 0 || computed === 0)) return stored
    return computed
  },

  normalizeSale(s) {
    if (!s) return s
    const sub = this.subtotal(s)
    const tot = this.saleTotal(s)
    return {
      ...s,
      status: s.status === 'cancelado' ? 'anulado' : s.status,
      subtotal: sub,
      total: tot,
      items: Array.isArray(s.items) ? s.items : []
    }
  },

  getCached(companyId = null) {
    const raw = base.getCached(companyId)
    if (!raw) return null
    return raw.map((s) => this.normalizeSale(s))
  },

  async list(options) {
    const raw = await base.list(options)
    return (raw || []).map((s) => this.normalizeSale(s))
  },

  // Una venta "pendiente" está vencida si tiene fecha límite y ya pasó.
  isOverdue(sale) {
    if (sale.status !== 'pendiente' || !sale.due_date) return false
    const today = new Date().toISOString().slice(0, 10)
    return sale.due_date < today
  },

  // Días de diferencia respecto a hoy (negativo = vencido hace N días,
  // positivo = faltan N días, null = sin fecha límite).
  daysUntilDue(sale) {
    if (!sale.due_date) return null
    const due = new Date(sale.due_date + 'T00:00:00')
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00')
    return Math.round((due - today) / (1000 * 60 * 60 * 24))
  },

  // client_name / client_phone se resuelven a un cliente automáticamente.
  // due_date (string 'YYYY-MM-DD' u null) y notes son opcionales, pensados
  // para ventas con status 'pendiente'.
  async create({
    client_id,
    client_name,
    client_phone,
    client_doc,
    user_id,
    status,
    items,
    discount,
    payment_method,
    due_date,
    notes,
    receipt_type,
    serie,
    seller_name,
    order_type,
    idempotency_key,
    quote_id,
  }) {
    if (!items?.length) throw new Error('La venta necesita al menos un producto')
    const owner = getAccountScope()
    const client = client_id
      ? { id: client_id, name: client_name || 'Cliente' }
      : await clientsService.findOrCreateByName(client_name, client_phone, client_doc || null)
    requireCompany(owner)
    const normalizedDiscount = Number(discount) || 0

    if (isSupabaseConfigured && supabase) {
      const rpcPromise = companyRpc('create_sale_atomic', {
        p_client_id: client?.id || null,
        p_status: status || 'pagado',
        p_items: items,
        p_discount: normalizedDiscount,
        p_payment_method: payment_method || (status === 'pendiente' ? 'credito' : 'efectivo'),
        p_due_date: due_date || null,
        p_notes: notes || null,
        p_receipt_type: receipt_type || 'boleta',
        p_serie: serie || null,
        p_seller_name: seller_name || null,
        p_order_type: order_type || null,
        p_idempotency_key: idempotency_key || null,
        p_quote_id: quote_id || null,
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al registrar la venta.')), 10000)
      )
      const { data, error } = await Promise.race([rpcPromise, timeoutPromise])
      if (error) {
        throw new Error(error.message || 'No se pudo registrar la venta en el servidor.')
      }
      base.invalidate()
      productsService.invalidate()
      inventoryMovementsService.invalidate()
      return { ...this.normalizeSale(data), client }
    }

    // Modo demo local (sin Supabase configurado)
    const computedTotal = Math.max(
      items.reduce((acc, i) => acc + Number(i.quantity || 0) * Number(i.unit_price ?? i.price ?? 0), 0) - normalizedDiscount,
      0
    )
    const sale = await base.create({
      client_id: client.id,
      user_id,
      status: status || 'pagado',
      items,
      discount: normalizedDiscount,
      payment_method: payment_method || (status === 'pendiente' ? 'credito' : 'efectivo'),
      total: computedTotal,
      due_date: due_date || null,
      notes: notes || null,
      receipt_type: receipt_type || 'boleta',
      serie: serie || null,
      seller_name: seller_name || null,
      order_type: order_type || null,
      idempotency_key: idempotency_key || null,
    })
    for (const item of items) {
      await inventoryMovementsService.register({
        product_id: item.product_id,
        type: 'salida',
        quantity: item.quantity,
        reason: 'Venta',
        reference: sale.id,
        user_id: user_id || null,
      })
    }
    return { ...sale, client }
  },

  // Corrige el cliente y/o la fecha de una venta ya creada (para arreglar
  // errores de captura). No toca los productos ni el total.
  // client_name/client_phone: si se pasan, se resuelve (o crea) el cliente
  // correcto y se reasigna la venta a él. created_at: string ISO opcional.
  async correct(saleId, { client_name, client_phone, created_at }) {
    const patch = {}
    if (client_name && client_name.trim()) {
      const owner = getAccountScope()
      const client = await clientsService.findOrCreateByName(client_name, client_phone)
      requireCompany(owner)
      patch.client_id = client.id
    }
    if (created_at) {
      patch.created_at = created_at
    }
    if (Object.keys(patch).length === 0) return null
    return base.update(saleId, patch)
  },

  async getById(saleId) {
    const list = await this.list()
    return list.find((s) => String(s.id) === String(saleId)) || null
  },

  // Anulación formal de venta con retorno automático de stock al Kardex.
  // Cambia el estado a 'anulado' y genera movimientos de 'entrada' para
  // reintegrar las cantidades exactas al almacén físico.
  async cancel(saleId, { reason = 'Anulación de venta', userId = null } = {}) {
    const cleanReason = (reason || 'Anulación de venta').trim()

    if (isSupabaseConfigured && supabase) {
      const rpcPromise = companyRpc('void_sale_atomic', {
        p_sale_id: saleId,
        p_reason: cleanReason,
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al anular la venta.')), 10000)
      )
      const { data, error } = await Promise.race([rpcPromise, timeoutPromise])
      if (error) {
        throw new Error(error.message || 'No se pudo anular la venta.')
      }
      base.invalidate()
      productsService.invalidate()
      inventoryMovementsService.invalidate()
      return this.normalizeSale(data)
    }

    // Modo demo local (sin Supabase configurado)
    const sale = await this.getById(saleId)
    if (!sale) throw new Error('Venta no encontrada')
    if (sale.status === 'anulado') throw new Error('Esta venta ya fue anulada previamente')

    const cancelNote = `[ANULADA ${new Date().toLocaleDateString('es-PE')}]: ${cleanReason}`
    const updatedNotes = sale.notes ? `${sale.notes} | ${cancelNote}` : cancelNote

    const updated = await base.update(saleId, {
      status: 'anulado',
      notes: updatedNotes,
    })

    // Retorno automático de stock a almacén para cada ítem vendido
    const items = Array.isArray(sale.items) ? sale.items : []
    for (const item of items) {
      const pid = item.product_id
      const qty = Number(item.quantity) || 0
      if (pid && qty > 0) {
        await inventoryMovementsService.register({
          product_id: pid,
          type: 'entrada',
          quantity: qty,
          reason: `Retorno por anulación de venta #${String(sale.id).slice(0, 8)}: ${cleanReason}`,
          reference: sale.id,
          user_id: userId || null,
        })
      }
    }

    return this.normalizeSale(updated)
  },
}
