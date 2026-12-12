import { lazy, Suspense, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { number } from '../../utils/dashboard'
import { groupActivity, stockGroups } from '../../utils/moduleAnalytics'

const ActivityChart = lazy(() => import('./ActivityChart'))
const colors = ['#0d9488', '#537ee1', '#f3b458', '#9176da', '#94a3b8']
const count = () => 1

export function Trend({ title, records, amount = count, format = number, days }) {
  const [range, setRange] = useState('months')
  const period = days || range
  const data = groupActivity(records, period, amount)
  return (
    <section className="module-panel module-trend">
      <div className="module-row">
        <h2>{title}</h2>
        {days ? <span className="db-caption">{days === 1 ? 'Hoy' : `Últimos ${days} días`}</span> : (
          <select value={period} onChange={e => setRange(e.target.value)} aria-label={`Periodo de ${title}`}>
            <option value="7">7 días</option>
            <option value="30">30 días</option>
            <option value="months">6 meses</option>
            <option value="year">Este año</option>
          </select>
        )}
      </div>
      <strong>{format(data.reduce((sum, p) => sum + p.value, 0))}</strong>
      {data.some(p => p.value !== 0) ? (
        <Suspense fallback={<p className="module-empty">Cargando gráfico…</p>}>
          <ActivityChart data={data} format={format} title={title} />
        </Suspense>
      ) : <p className="module-empty">Sin registros en este periodo</p>}
    </section>
  )
}

export function Breakdown({ title, rows, format = number, children }) {
  const total = rows.reduce((sum, [, value]) => sum + Math.max(0, value), 0)
  return (
    <section className="module-panel module-breakdown">
      <div className="module-row">
        <h2>{title}</h2>
        {children}
      </div>
      <div className="module-bar" aria-hidden>
        {total > 0 && rows.map(([, value], i) => (
          <div key={i} style={{ width: Math.max(0, value) / total * 100 + '%', background: colors[i] }} />
        ))}
      </div>
      {rows.length ? (
        <ul>
          {rows.map(([label, value], i) => (
            <li key={i}>
              <i style={{ background: colors[i] }} />
              <span title={label}>{label}</span>
              <b>{format(value)}</b>
              <small>{total ? Math.round(Math.max(0, value) / total * 100) + '%' : '—'}</small>
            </li>
          ))}
        </ul>
      ) : <p className="module-empty">Sin registros</p>}
    </section>
  )
}

export function InventoryBreakdown({ products, categories, format }) {
  const [metric, setMetric] = useState('value')
  const rows = stockGroups(products, categories, metric)
  return (
    <Breakdown title="Inventario por categoría" rows={rows} format={metric === 'value' ? format : number}>
      <select value={metric} onChange={e => setMetric(e.target.value)} aria-label="Medida del inventario">
        <option value="value">Valor</option>
        <option value="units">Unidades</option>
        <option value="products">Productos</option>
      </select>
    </Breakdown>
  )
}

export function QuickActions({ actions }) {
  return (
    <section className="module-panel module-shortcuts">
      <h2>Acciones rápidas</h2>
      <div>
        {actions.map(({ icon: Icon, label, onClick, count }) => (
          <button type="button" key={label} onClick={onClick}>
            <Icon size={16} aria-hidden />
            <span>{label}</span>
            {count != null && <span className="db-amber db-action-count">{count}</span>}
            <ChevronRight className="ml-auto" size={14} />
          </button>
        ))}
      </div>
    </section>
  )
}
