import AuthOverlay from '../ui/AuthOverlay'
import AccessVersion from '../ui/AccessVersion'
import Assistant from '../Assistant'
import { getAccountScope } from '../../lib/companyContext'
import { verifyCompany, VerificationError } from '../../lib/accountVerification'
import { Fragment, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { companySettingsService } from '../../services/companySettingsService'
import { isSupabaseConfigured } from '../../lib/supabaseClient'

export default function ProtectedRoute({ children, adminOnly = false, platformAdminOnly = false }) {
  const { user, loading, profileLoaded, profileError, authTransition, isAdmin, needsOnboarding, isPlatformAdmin, logout } = useAuth()
  const location = useLocation()
  const scope = getAccountScope()
  const [company, setCompany] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const checkCompany = isSupabaseConfigured && !!user?.company_id && user.active !== false && !isPlatformAdmin

  useEffect(() => {
    if (!checkCompany) return
    let cancelled = false
    verifyCompany(scope).then(row => {
      if (cancelled || !row || scope !== getAccountScope()) return
      setCompany({ scope, row })
      if (row.active && row.id === user.company_id) {
        companySettingsService.get({ forceRefresh: true }).catch(() => {})
      }
    }).catch(error => {
      if (cancelled || scope !== getAccountScope()) return
      setCompany({ scope, error: error instanceof VerificationError ? error.message : 'No se pudo verificar tu empresa. Vuelve a intentarlo.' })
    })
    return () => { cancelled = true }
  }, [checkCompany, scope, user?.company_id, attempt])

  const companyError = checkCompany && company?.scope === scope && company.row?.id !== user.company_id
  if (profileError || companyError) {
    return (
      <div className="erp-shell min-h-screen flex items-center justify-center flex-col gap-4 text-center p-6">
        <h1 className="font-semibold text-xl">No pudimos abrir tu espacio de trabajo</h1>
        <p role="alert" className="max-w-md text-base">{profileError || company?.error || 'La empresa no coincide con tu perfil. Vuelve a iniciar sesión.'}</p>
        <button className="module-button module-primary" onClick={() => {
          if (profileError) return window.location.reload()
          setCompany(null)
          setAttempt(value => value + 1)
        }}>Reintentar</button>
        <button onClick={logout}>Cerrar sesión</button>
        <AccessVersion />
      </div>
    )
  }
  const companyActive = !checkCompany || company?.row?.active !== false
  if (loading || (isSupabaseConfigured && user && !profileLoaded) || (checkCompany && company?.scope !== scope)) {
    return authTransition ? null : <AuthOverlay transition={{ type: 'login', title: 'Cargando tu espacio de trabajo', subtitle: 'Estamos verificando tu cuenta y tu empresa.' }} />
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
