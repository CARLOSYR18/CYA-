import Assistant from '../Assistant'
import { getAccountScope } from '../../lib/companyContext'
import { Fragment, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { companySettingsService } from '../../services/companySettingsService'
import { isSupabaseConfigured } from '../../lib/supabaseClient'

export default function ProtectedRoute({ children, adminOnly = false, platformAdminOnly = false }) {
  const { user, loading, profileLoaded, profileError, isAdmin, needsOnboarding, isPlatformAdmin, logout } = useAuth()
  const location = useLocation()
  const scope = getAccountScope()
  const [company, setCompany] = useState(null)
  const checkCompany = isSupabaseConfigured && !!user?.company_id && user.active !== false && !isPlatformAdmin

  useEffect(() => {
    if (!checkCompany) return
    let cancelled = false
    companySettingsService.get({ forceRefresh: true }).then(row => {
      if (!cancelled) setCompany({ scope, row })
    }).catch(() => {
      if (!cancelled) setCompany({ scope, row: null })
    })
    return () => { cancelled = true }
  }, [checkCompany, scope])

  if (profileError || (checkCompany && company?.scope === scope && company.row?.id !== user.company_id)) {
    return (
      <div className="min-h-screen flex items-center justify-center flex-col gap-4 text-center p-6 dark:text-white">
        <p role="alert">No se pudo confirmar tu cuenta y empresa. Comprueba tu conexión.</p>
        <button className="module-button module-primary" onClick={() => window.location.reload()}>Reintentar</button>
        <button onClick={logout}>Cerrar sesión</button>
      </div>
    )
  }
  const companyActive = !checkCompany || company?.row?.active !== false
  if (loading || (isSupabaseConfigured && user && !profileLoaded) || (checkCompany && company?.scope !== scope)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white/90 dark:bg-[#0c0d12]/92 backdrop-blur-md p-4 animate-fade-in select-none">
        <div className="relative mb-4 flex items-center justify-center">
          <div className="w-14 h-14 rounded-full border-4 border-slate-200/90 dark:border-zinc-800" />
          <div className="absolute w-14 h-14 rounded-full border-4 border-indigo-600 dark:border-indigo-400 border-t-transparent animate-spin" />
        </div>
        <p className="text-sm font-bold text-slate-800 dark:text-zinc-200 font-display">
          Cargando espacio de trabajo…
        </p>
        <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
          Verificando sesión segura
        </p>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  // Acceso restringido exclusivo a Super Administrador
  if (platformAdminOnly && !isPlatformAdmin) return <Navigate to="/" replace />

  // El Super Administrador de la plataforma solo accede a su panel general y a su perfil, no a los módulos de empresas
  if (isPlatformAdmin && location.pathname !== '/admin-plataforma' && location.pathname !== '/perfil') {
    return <Navigate to="/admin-plataforma" replace />
  }

  // Todo usuario autenticado sin empresa asignada debe completar el registro de su empresa
  if (needsOnboarding && user.active !== false && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }

  if (!needsOnboarding && location.pathname === '/onboarding') {
    return <Navigate to="/" replace />
  }

  if (adminOnly && !isAdmin) return <Navigate to="/" replace />

  if (user?.active === false || !companyActive) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base-bg text-center px-4">
        <div className="max-w-sm w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-xl">
          <p className="text-slate-900 dark:text-zinc-100 font-display text-xl font-bold mb-2">Cuenta desactivada</p>
          <p className="text-slate-500 dark:text-zinc-400 text-sm mb-5">Contacta al soporte para reactivar tu cuenta.</p>
          <button
            type="button"
            onClick={() => logout && logout()}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    )
  }

  return (
    <Fragment key={user.id + ':' + user.company_id}>
      {children}
      {user.company_id && !isPlatformAdmin && <Assistant />}
    </Fragment>
  )
}
