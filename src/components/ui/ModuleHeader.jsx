import { ArrowLeft } from 'lucide-react'

export default function ModuleHeader({ title, description, onBack, children }) {
  return (
    <div className="module-heading">
      <div className="module-intro">
        {onBack && (
          <button type="button" className="module-back" onClick={onBack} aria-label="Volver" title="Volver">
            <ArrowLeft size={18} />
          </button>
        )}
        <div className="min-w-0">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}
