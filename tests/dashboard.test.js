import { describe, expect, it } from 'vitest'
import { dailyActivity, localDay, rankings, summarizeSales, summarizeStock } from '../src/utils/dashboard'

const invoices = [
  { day: '2026-11-28', status: 'pendiente', total: 30, items: [] },
  { day: '2026-12-01', status: 'pagado', total: 50, items: [] },
  { day: '2026-12-03', status: 'pendiente', total: 20, items: [] },
  { day: '2026-12-04', status: 'anulado', total: 400, items: [{ name: 'Anulado', qty: 2, price: 200 }] }
]

describe('Indicadores del dashboard', () => {
  it('separa el saldo pendiente histórico de la facturación mensual', () => {
    expect(summarizeSales(invoices, '2026-12')).toEqual({
      billed: 70, count: 2, pending: 50, unpaid: 2, average: 35
    })
  })

  it('un mes sin operaciones no hereda el acumulado', () => {
    expect(summarizeSales(invoices, '2027-01').billed).toBe(0)
  })

  it('agrupa por fecha de Lima al cambiar de mes', () => {
    expect(localDay('2026-12-01T04:59:00Z')).toBe('2026-11-30')
    expect(localDay('2026-12-01T05:00:00Z')).toBe('2026-12-01')
    expect(localDay('2026-12-01')).toBe('2026-12-01')
  })

  it('filtra actividad por rango e ignora anulaciones', () => {
    const days = dailyActivity(invoices, [
      { type: 'entrada', quantity: '7', created_at: '2026-12-07T20:00:00Z' },
      { type: 'salida', quantity: 1, created_at: '2026-12-08T02:00:00Z' }
    ], '2026-12-07', 7)
    expect(days.map(row => row.sales)).toEqual([50, 0, 20, 0, 0, 0, 0])
    expect(days.at(-1)).toMatchObject({ incoming: 7, outgoing: 1 })
  })

  it('no genera actividad si no hay registros recientes', () => {
    const days = dailyActivity(invoices, [], '2027-05-01', 90)
    expect(days).toHaveLength(90)
    expect(days.every(d => !d.orders && !d.sales && !d.incoming && !d.outgoing)).toBe(true)
  })

  it('el stock físico no duplica los kits ni cuenta el mínimo cero como cinco', () => {
    const stock = summarizeStock([
      { stock: 4, cost_price: 2, min_stock: 0, category_id: 'a' },
      { stock: 2, cost_price: 1, min_stock: 3 },
      { stock: 3, cost_price: 50, is_kit: true }
    ], [{ id: 'a', name: 'A' }])
    expect(stock.units).toBe(6)
    expect(stock.value).toBe(10)
    expect(stock.alerts).toHaveLength(1)
    expect(stock.distribution).toEqual([{ name: 'A', qty: 4 }, { name: 'Sin categoría', qty: 2 }])
  })

  it('excluye ventas anuladas del ranking', () => {
    expect(rankings(invoices).products).toEqual([])
  })
})
