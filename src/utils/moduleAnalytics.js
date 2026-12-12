import { localDay, dateLabel } from './dashboard'

export function groupActivity(records, period, amount, today = localDay(new Date())) {
  const days = Number(period)
  const points = new Map()
  const end = Date.parse(today + 'T12:00:00Z')
  const month = new Date(end)
  month.setUTCDate(1)
  const count = days || (period === 'year' ? month.getUTCMonth() + 1 : 6)
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(month)
    date.setUTCMonth(date.getUTCMonth() - i)
    const day = localDay(days ? end - i * 86400000 : date)
    const label = dateLabel(day, days ? { day: 'numeric', month: 'short' } : { month: 'short', year: '2-digit' })
    points.set(days ? day : day.slice(0, 7), { label, value: 0 })
  }
  for (const record of records) {
    const day = localDay(record.created_at || record.createdAt)
    if (!day || day > today) continue
    const point = points.get(days ? day : day.slice(0, 7))
    if (point) point.value += Number(amount(record)) || 0
  }
  return [...points.values()]
}

export function stockGroups(products, categories, metric) {
  const names = new Map(categories.map(c => [c.id, c.name]))
  const groups = new Map()
  for (const product of products) {
    if (product.is_kit && metric !== 'products') continue
    const category = names.get(product.category_id) || 'Sin categoría'
    const qty = Number(product.stock) || 0
    const cost = Number(product.cost_price) || Number(product.sale_price) || 0
    const amount = metric === 'products' ? 1 : metric === 'value' ? cost * qty : qty
    groups.set(category, (groups.get(category) || 0) + amount)
  }
  const rows = [...groups].sort((a, b) => b[1] - a[1])
  if (rows.length <= 5) return rows
  return [...rows.slice(0, 4), ['Resto de categorías', rows.slice(4).reduce((sum, row) => sum + row[1], 0)]]
}
