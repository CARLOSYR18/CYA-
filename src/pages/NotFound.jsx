import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="erp-shell flex flex-col items-center justify-center text-center px-6">
      <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">Error 404</p>
      <h1 className="font-semibold text-2xl mt-3 mb-2">Página no encontrada</h1>
      <p className="text-sm text-slate-600 max-w-xs leading-relaxed mb-6">La página que buscas no está disponible.</p>
      <Link to="/" className="module-button inline-flex module-primary">Volver al panel</Link>
    </div>
  )
}
