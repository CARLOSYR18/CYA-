import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

export default function Metric({ icon: Icon, title, value, caption, tone = 'teal', to, onClick, selected, loading, unavailable = false }) {
  const action = unavailable ? undefined : onClick
  const Element = to ? Link : action ? 'button' : 'div'
  return (
    <Element className="db-card db-metric" to={to} onClick={action} aria-pressed={selected}
      type={!to && action ? 'button' : undefined}>
      <div className="db-flex">
        <span className={`db-symbol db-${tone}`}><Icon size={17} aria-hidden /></span>
        <span>{title}</span>
        {(action || to) && <ArrowUpRight size={15} className="ml-auto shrink-0" />}
      </div>
      {loading ? (
        <div className="animate-pulse py-4" role="status" aria-label="Cargando indicador">
          <div className="h-6 w-2/3 bg-slate-100 rounded" />
        </div>
      ) : unavailable ? (
        <><strong>—</strong><span className="db-caption">No disponible</span></>
      ) : (
        <>
          <strong className={typeof value === 'string' && value.length > 16 ? 'metric-long' : undefined}>{value}</strong>
          <span className="db-caption">{caption}</span>
        </>
      )}
    </Element>
  )
}
