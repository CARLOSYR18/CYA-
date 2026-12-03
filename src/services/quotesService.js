import { createCrudService } from './crudFactory'
import { salesService } from './salesService'
import { isSupabaseConfigured } from '../lib/supabaseClient'

const base = createCrudService('quotes', { orderBy: 'created_at', ascending: false })

export const quotesService = {
  ...base,

  subtotal(quote) {
    if (!quote?.items || !Array.isArray(quote.items)) return Number(quote?.subtotal) || 0
    return quote.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 1) * (Number(it.unit_price ?? it.price) || 0),
      0
    )
  },

  quoteTotal(quote) {
    const sub = this.subtotal(quote)
    const discount = Number(quote?.discount || 0)
    const computed = Math.max(sub - discount, 0)
    const stored = quote?.total != null && !isNaN(Number(quote.total)) ? Number(quote.total) : null
    if (stored != null && (stored > 0 || computed === 0)) return stored
    return computed
  },

  normalize(q) {
    if (!q) return q
    const items = Array.isArray(q.items)
      ? q.items
      : typeof q.items === 'string'
      ? (() => { try { return JSON.parse(q.items) } catch { return [] } })()
      : []
    const normalized = { ...q, items }
    return {
      ...normalized,
      subtotal: this.subtotal(normalized),
      total: this.quoteTotal(normalized),
    }
  },

  getCached(companyId = null) {
    const raw = base.getCached(companyId)
    if (!raw) return null
    return raw.map((q) => this.normalize(q))
  },

  async list(options) {
    const raw = await base.list(options)
    return (raw || []).map((q) => this.normalize(q))
  },

  isExpired(quote) {
    if (!quote || quote.status === 'convertida' || quote.status === 'rechazada') return false
    if (!quote.valid_until) return false
    const today = new Date().toISOString().slice(0, 10)
    return quote.valid_until < today
  },

  async createQuote(payload) {
    const sub = this.subtotal(payload)
    const discount = Number(payload.discount || 0)
    const total = Math.max(sub - discount, 0)
    const code = payload.quote_number || `COT-${String(Date.now()).slice(-6)}`
    return base.create({
      ...payload,
      quote_number: code,
      subtotal: sub,
      discount,
      total,
      status: payload.status || 'pendiente',
    })
  },

  async convertToSale(quote, { paymentMethod = 'efectivo', paymentStatus = 'pagado', receiptType = 'boleta', userId = null } = {}) {
    const q = this.normalize(quote)
    if (!q.items?.length) throw new Error('La cotización no tiene productos para convertir a venta.')

    const salePayload = {
      client_id: q.client_id || null,
      client_name: q.client_name || 'Cliente Particular',
      client_phone: q.client_phone || '',
      discount: Number(q.discount || 0),
      payment_method: paymentStatus === 'pendiente' ? 'credito' : paymentMethod,
      status: paymentStatus,
      receipt_type: receiptType,
      notes: q.notes ? `Desde ${q.quote_number || 'Cotización'}: ${q.notes}` : `Convertida desde ${q.quote_number || 'Cotización'}`,
      items: q.items.map((it) => ({
        product_id: it.product_id,
        quantity: Number(it.quantity) || 1,
        unit_price: Number(it.unit_price ?? it.price) || 0,
      })),
      idempotency_key: `quote-${q.id}`,
      quote_id: q.id,
      ...(userId ? { user_id: userId } : {}),
    }

    const createdSale = await salesService.create(salePayload)

    if (!isSupabaseConfigured) {
      await base.update(q.id, {
        status: 'convertida',
        converted_sale_id: createdSale?.id || null,
      })
    } else {
      base.invalidate()
    }

    return createdSale
  },
}
