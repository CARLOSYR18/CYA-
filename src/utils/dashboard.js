const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' })
export const number = value => Number(value).toLocaleString('es-PE')

export function localDay(value) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : dayFormatter.format(date)
}

export function dateLabel(day, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return day ? new Date(day + 'T12:00:00Z').toLocaleDateString('es-PE', { ...options, timeZone: 'America/Lima' }) : 'Sin fecha'
}

export function summarizeSales(invoices, month) {
  let billed = 0, count = 0, pending = 0, unpaid = 0
  for (const invoice of invoices) {
    if (invoice.status === 'anulado') continue
    if (invoice.day.startsWith(month)) {
      billed += invoice.total
      count++
    }
    if (invoice.status === 'pendiente') {
      pending += invoice.total
      unpaid++
    }
  }
  return { billed, count, pending, unpaid, average: count ? billed / count : 0 }
}

export function dailyActivity(invoices, movements, today, period) {
  const days = new Map()
  const end = Date.parse(today + 'T12:00:00Z')
  for (let offset = period - 1; offset >= 0; offset--) {
    const day = localDay(end - offset * 86400000)
    days.set(day, { day, sales: 0, orders: 0, incoming: 0, outgoing: 0 })
  }
  for (const invoice of invoices) {
    const row = days.get(invoice.day)
    if (!row || invoice.status === 'anulado') continue
    row.sales += invoice.total
    row.orders++
  }
  for (const movement of movements) {
    const row = days.get(localDay(movement.created_at))
    if (!row) continue
    if (movement.type === 'entrada') row.incoming += Number(movement.quantity) || 0
    if (movement.type === 'salida') row.outgoing += Number(movement.quantity) || 0
  }
  return Array.from(days.values())
}

export function summarizeStock(products, categories) {
  const names = new Map(categories.map(c => [c.id, c.name]))
  const groups = new Map()
  const alerts = []
  let units = 0, value = 0, physical = 0, available = 0
  for (const p of products) {
    if (p.is_kit) continue
    const stock = Number(p.stock) || 0
    const minimum = Number(p.min_stock ?? 5)
    physical++
    if (stock > 0) available++
    if (stock <= minimum) alerts.push({ ...p, stock, minimum })
    units += stock
    value += stock * (Number(p.cost_price) || Number(p.sale_price) || 0)
    const category = names.get(p.category_id) || 'Sin categoría'
    groups.set(category, (groups.get(category) || 0) + stock)
  }
  const distribution = Array.from(groups, ([name, qty]) => ({ name, qty }))
    .filter(group => group.qty > 0).sort((a, b) => b.qty - a.qty)
  return { units, value, physical, available, distribution, alerts: alerts.sort((a, b) => a.stock - b.stock) }
}

export function rankings(invoices) {
  const products = new Map()
  const clients = new Map()
  for (const invoice of invoices) {
    if (invoice.status === 'anulado') continue
    for (const item of invoice.items) {
      const key = item.product_id || item.name
      const product = products.get(key) || { key, name: item.name, qty: 0, amount: 0 }
      product.qty += item.qty
      product.amount += item.qty * item.price
      products.set(key, product)
    }
    const key = invoice.client_id || invoice.client_name
    if (!key || ['Cliente Ocasional', 'Venta Directa'].includes(key)) continue
    const client = clients.get(key) || { key, name: invoice.customer, qty: 0, amount: 0 }
    client.qty++
    client.amount += invoice.total
    clients.set(key, client)
  }
  return {
    products: [...products.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
    clients: [...clients.values()].sort((a, b) => b.amount - a.amount).slice(0, 5)
  }
}
