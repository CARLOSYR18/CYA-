import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

export default function Metric({ icon: Icon, title, value, caption, tone = 'teal', to, onClick, selected, loading }) {
  const Element = to ? Link : onClick ? 'button' : 'div'
  return (
    <Element className="db-card db-metric" to={to} onClick={onClick} aria-pressed={selected}
      type={!to && onClick ? 'button' : undefined}>
      <div className="db-flex">
        <span className={`db-symbol db-${tone}`}><Icon size={17} aria-hidden /></span>
        <span>{title}</span>
        {(onClick || to) && <ArrowUpRight size={15} className="ml-auto shrink-0" />}
      </div>
      {loading ? (
        <div className="animate-pulse py-4" role="status" aria-label="Cargando indicador">
          <div className="h-6 w-2/3 bg-slate-100 rounded" />
        </div>
      ) : (
        <>
          <strong className={typeof value === 'string' && value.length > 16 ? 'metric-long' : undefined}>{value}</strong>
          <span className="db-caption">{caption}</span>
        </>
      )}
    </Element>
  )
}
