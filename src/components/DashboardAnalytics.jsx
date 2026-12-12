import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChartNoAxesCombined, ChevronRight } from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis, PieChart, Pie, Cell
} from 'recharts'
import { dailyActivity, dateLabel, number } from '../utils/dashboard'

const palette = ['#0d9488', '#537ee1', '#f3b458', '#9176da', '#94a3b8']
const shortNumber = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 })
const shortDate = day => dateLabel(day, { day: 'numeric', month: 'short' })

function StockChart({ stock }) {
  const [hover, setHover] = useState(null)
  const data = stock.distribution.slice(0, 5)
  if (stock.distribution.length > 5) {
    data[4] = { name: 'Otras categorías', qty: stock.distribution.slice(4).reduce((sum, item) => sum + item.qty, 0) }
  }
  const total = data.reduce((sum, item) => sum + item.qty, 0)
  const selected = data[hover]

  return (
    <section className="db-card db-panel db-stock">
      <div className="db-between">
        <h2>Stock por categoría</h2>
        <Link className="db-icon" to="/categorias" aria-label="Gestionar categorías"><ArrowUpRight size={17} /></Link>
      </div>
      {total ? (
        <>
          <div className="db-donut">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="qty" nameKey="name" innerRadius="74%" outerRadius="96%"
                  startAngle={90} endAngle={-270} stroke="var(--surface)" strokeWidth={2}
                  isAnimationActive={false} onMouseEnter={(_, index) => setHover(index)} onMouseLeave={() => setHover(null)}>
                  {data.map((item, index) => (
                    <Cell key={index} fill={palette[index]} opacity={selected && index !== hover ? 0.4 : 1} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div><strong>{number(selected?.qty ?? total)}</strong><small>{selected?.name || 'Unidades'}</small></div>
          </div>
          <ul className="db-legend">
            {data.map((item, index) => (
              <li key={index} onMouseEnter={() => setHover(index)} onMouseLeave={() => setHover(null)}>
                <i style={{ background: palette[index] }} />
                <span className="truncate" title={item.name}>{item.name}</span>
                <b>{number(item.qty)}</b>
                <span>{(100 * item.qty / total).toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </>
      ) : <div className="db-empty">Sin unidades en stock</div>}
      {stock.physical > 0 && (
        <div className="db-availability">
          <div className="db-between">
            <span>Productos con stock</span>
            <b>{number(stock.available)} de {number(stock.physical)}</b>
          </div>
          <div aria-hidden><div style={{ width: `${100 * stock.available / stock.physical}%` }} /></div>
        </div>
      )}
    </section>
  )
}

function DayTooltip({ active, payload, formatMoney, sales }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="db-card db-tooltip">
      <b>{dateLabel(row.day)}</b>
      {sales ? <p>{row.orders} ventas · {formatMoney(row.sales)}</p> : (
        <><p>Entradas · {number(row.incoming)}</p><p>Salidas · {number(row.outgoing)}</p></>
      )}
    </div>
  )
}

export default function DashboardAnalytics({ invoices, movements, stock, today, currency, formatMoney }) {
  const [period, setPeriod] = useState(30)
  const [sales, setSales] = useState(true)
  const days = useMemo(() => dailyActivity(invoices, movements, today, period), [invoices, movements, today, period])
  const sum = key => days.reduce((total, day) => total + day[key], 0)
  const orders = sum('orders')
  const revenue = sum('sales')
  const incoming = sum('incoming')
  const outgoing = sum('outgoing')
  const hasData = sales ? orders > 0 : incoming + outgoing > 0
  const metrics = sales ? [
    ['Ventas', formatMoney(revenue)],
    ['Operaciones', number(orders)],
    ['Ticket promedio', orders ? formatMoney(revenue / orders) : '—'],
  ] : [
    ['Entradas', number(incoming), palette[0]],
    ['Salidas', number(outgoing), palette[1]],
    ['Balance', number(incoming - outgoing) + ' uds.'],
  ]
  const Chart = sales ? AreaChart : BarChart

  return (
    <>
      <section className="db-card db-panel">
        <div className="db-between">
          <h2>Actividad del negocio</h2>
          <select className="db-input" aria-label="Periodo de actividad" value={period} onChange={e => setPeriod(Number(e.target.value))}>
            {[7, 30, 90].map(n => <option key={n} value={n}>Últimos {n} días</option>)}
          </select>
        </div>
        <div className="db-between db-chart-controls">
          <div className="db-switch">
            <button aria-pressed={sales} onClick={() => setSales(true)}>Ventas</button>
            <button aria-pressed={!sales} onClick={() => setSales(false)}>Almacén</button>
          </div>
          <Link className="db-link" to={sales ? '/ventas' : '/movimientos'}>Ver historial <ChevronRight size={14} /></Link>
        </div>
        <dl className="db-total">
          {metrics.map(([label, value, color]) => (
            <div key={label}>
              <dt>{color && <i style={{ background: color }} />}{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {hasData ? (
          <div className="db-graph" role="img" aria-label={`${sales ? 'Ventas diarias en ' + currency : 'Entradas y salidas diarias en unidades'} del ${shortDate(days[0].day)} al ${shortDate(today)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <Chart data={days} margin={{ top: 10, right: 10, bottom: 0, left: 0 }} accessibilityLayer>
                <defs>
                  <linearGradient id="db-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.29} />
                    <stop offset="100%" stopColor="#14b8a6" stopOpacity={0.015} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
                <XAxis dataKey="day" tickFormatter={shortDate} axisLine={false} tickLine={false} minTickGap={24}
                  tickMargin={10} tick={{ fill: 'var(--muted)', fontSize: 11 }} interval="preserveStartEnd" />
                <YAxis axisLine={false} tickLine={false} tickMargin={8} tickCount={5} tickFormatter={v => shortNumber.format(v)}
                  width={50} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <Tooltip cursor={sales ? { stroke: '#0d9488', strokeDasharray: '4 4' } : { fill: 'var(--soft)' }}
                  content={<DayTooltip sales={sales} formatMoney={formatMoney} />} />
                {sales ? (
                  <Area type="monotone" dataKey="sales" stroke="var(--curve)" strokeWidth={2.6} fill="url(#db-area)"
                    dot={period === 7 ? { r: 3, fill: 'var(--surface)' } : false} isAnimationActive={false} />
                ) : ['incoming', 'outgoing'].map((key, i) => (
                  <Bar key={key} dataKey={key} fill={palette[i]} maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                ))}
              </Chart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="db-empty"><ChartNoAxesCombined size={26} />Sin {sales ? 'ventas' : 'movimientos'} en los últimos {period} días</div>
        )}
      </section>
      <StockChart stock={stock} />
    </>
  )
}
