import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase, isSupabaseConfigured, authStorageKey } from '../lib/supabaseClient'
import { verifyProfile, VerificationError } from '../lib/accountVerification'
import { seedData } from '../data/seed'
import { localDb } from '../lib/localDb'
import { getAccountScope, setAccountScope } from '../lib/companyContext'
import { isPlatformAdminEmail } from '../lib/superAdmin'
import { invalidateCache } from '../services/crudFactory'
import { clearStoredCompany, companySettingsService } from '../services/companySettingsService'
import AuthOverlay from '../components/ui/AuthOverlay'
import LogoutConfirmModal from '../components/ui/LogoutConfirmModal'

const AuthContext = createContext(null)
const SESSION_KEY = 'inventory_erp_session'
const LOGOUT_NOTICE_KEY = 'inventory_erp_local_logout'
const LOCAL_LOGOUT = 'Cerraste sesión en este navegador. El servidor no pudo confirmar el cierre.'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState(false)
  const [authTransition, setAuthTransition] = useState(null)
  const [logoutNotice, setLogoutNotice] = useState('')
  const signingOut = useRef(false)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)
  const currentUserIdRef = useRef(null)
  const pending = useRef(null)
  const scheduledProfile = useRef(null)
  const legacyPhoto = useRef(null)
  const profileLoaded = !loading && !profileError

  function resetAccount(nextId = null) {
    clearTimeout(scheduledProfile.current)
    legacyPhoto.current = null
    pending.current = null
    currentUserIdRef.current = nextId
    clearStoredCompany()
    setAccountScope(null)
    invalidateCache(null, { silent: true })
    setUser(null)
    setConfirmLogoutOpen(false)
    setProfileError(false)
    setLoading(Boolean(nextId))
  }

  function applyProfile(profile) {
    const before = getAccountScope()
    const account = setAccountScope(profile)
    if (account !== before) invalidateCache(null, { silent: true })
    setUser(previous => account === before && previous?.id === profile.id && profile.avatar_url === undefined
      ? { ...profile, avatar_url: previous.avatar_url }
      : profile)
    setProfileError(false)
    setLoading(false)
  }

  function loadProfile(authUser) {
    if (!authUser?.id || currentUserIdRef.current !== authUser.id) return Promise.resolve(null)
    clearTimeout(scheduledProfile.current)
    if (pending.current) return pending.current
    const request = Promise.resolve().then(async () => {
      if (pending.current !== request) return null
      const data = await verifyProfile(authUser.id, () => pending.current === request)
      if (pending.current !== request || !data) return null
      const platform = data.is_platform_admin === true
      const photo = authUser.user_metadata?.avatar_url
      legacyPhoto.current = typeof photo === 'string' && photo.startsWith('data:image/') ? photo : null
      const profile = {
        id: authUser.id,
        email: authUser.email,
        full_name: data.full_name || authUser.user_metadata?.full_name || authUser.email?.split('@')[0],
        role: platform ? 'superadmin' : data.role || 'empleado',
        is_platform_admin: platform,
        company_id: platform ? null : data.company_id || null,
        active: data.active !== false,
      }
      applyProfile(profile)
      return profile
    }).catch(error => {
      if (pending.current !== request) return null
      const message = error instanceof VerificationError ? error.message : 'No se pudo cargar tu perfil. Vuelve a intentarlo.'
      resetAccount(authUser.id)
      setProfileError(message)
      setLoading(false)
      throw new Error(message)
    }).finally(() => {
      if (pending.current === request) pending.current = null
    })
    pending.current = request
    return request
  }

  // La foto es opcional. Un fallo o una respuesta de otra cuenta nunca
  // debe impedir el acceso ni sustituir una imagen recién guardada.
  const needsAvatar = isSupabaseConfigured && user?.active && user.avatar_url === undefined
  useEffect(() => {
    if (!needsAvatar) return
    const owner = getAccountScope()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    async function loadAvatar() {
      const { data, error } = await supabase.from('profiles').select('id,avatar_url')
        .eq('id', owner.userId).abortSignal(controller.signal).maybeSingle()
      if (controller.signal.aborted || error || data?.id !== owner.userId || getAccountScope() !== owner) return
      setUser(current => current?.id === owner.userId && current.avatar_url === undefined
        ? { ...current, avatar_url: data.avatar_url || null } : current)
    }
    loadAvatar().catch(() => {}).finally(() => clearTimeout(timeout))
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [needsAvatar, user?.id, user?.company_id])

  useEffect(() => {
    if (!isSupabaseConfigured) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null')
        const local = saved?.id && localDb.find('profiles', saved.id)
        if (local && local.active !== false) {
          delete local.password
          if (isPlatformAdminEmail(local.email)) {
            Object.assign(local, { is_platform_admin: true, role: 'superadmin', company_id: null })
          } else local.company_id ||= seedData.company_settings[0].id
          currentUserIdRef.current = local.id
          applyProfile(local)
        }
      } catch {}
      setLoading(false)
      return
    }

    // No restaurar datos comerciales ni permisos desde las claves globales antiguas.
    try {
      if (sessionStorage.getItem(LOGOUT_NOTICE_KEY)) {
        sessionStorage.removeItem(LOGOUT_NOTICE_KEY)
        setLogoutNotice(LOCAL_LOGOUT)
      }
      for (const key of ['cya_cached_company_id', 'cya_cached_profile', 'cya_last_user_id', 'cya_company_cache']) {
        localStorage.removeItem(key)
        sessionStorage.removeItem(key)
      }
    } catch {}

    let disposed = false
    const startupTimer = setTimeout(() => {
      if (disposed) return
      setProfileError('La sesión tardó demasiado en responder. Vuelve a intentarlo.')
      setLoading(false)
    }, 12000)
    const sync = authUser => {
      if (disposed) return
      clearTimeout(startupTimer)
      if (signingOut.current && authUser) return
      clearTimeout(scheduledProfile.current)
      if (!authUser) {
        resetAccount()
        return
      }
      if (currentUserIdRef.current !== authUser.id) resetAccount(authUser.id)
      // Consultar el perfil una vez liberado el callback de autenticación.
      if (pending.current) return
      scheduledProfile.current = setTimeout(() => {
        if (!disposed) loadProfile(authUser).catch(() => {})
      }, 0)
    }
    // INITIAL_SESSION ya entrega la sesión al abrir la app.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      sync(event === 'SIGNED_OUT' ? null : session?.user)
    })
    const onStorage = event => {
      if (event.key === authStorageKey && event.newValue === null) sync(null)
    }
    window.addEventListener('storage', onStorage)
    return () => {
      disposed = true
      window.removeEventListener('storage', onStorage)
      clearTimeout(startupTimer)
      pending.current = null
      clearTimeout(scheduledProfile.current)
      sub?.subscription?.unsubscribe?.()
    }
  }, [])

  async function runSessionTransition(type, action) {
    const transition = { type }
    setAuthTransition(transition)
    // La operación empieza de inmediato. El aviso permanece visible incluso si termina al instante.
    const minimumDisplay = new Promise(resolve => setTimeout(resolve, type === 'logout' ? 300 : 800))
    try {
      const result = await action()
      await minimumDisplay
      return result
    } finally {
      setAuthTransition(current => current === transition ? null : current)
    }
  }

  function login(email, password) {
    setLogoutNotice('')
    return runSessionTransition('login', () => signIn(email, password))
  }

  async function signIn(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase()
    const cleanPassword = (password || '').trim()

    if (isSupabaseConfigured) {
      // Timeout de 12 segundos para evitar que la interfaz se quede pegada si falla la red móvil
      const loginPromise = supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword
      })
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('La conexión tardó demasiado. Por favor verifica tu señal de internet o intenta nuevamente.')), 12000)
      )

      const { data, error } = await Promise.race([loginPromise, timeoutPromise])

      if (error) {
        const msg = (error.message || '').toLowerCase()
        if (msg.includes('email not confirmed')) {
          throw new Error('El correo electrónico aún no ha sido verificado. Confírmalo en Supabase o desactiva "Confirm email" en Auth Providers.')
        }
        if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
          throw new Error('Credenciales incorrectas. Verifica que el correo y la contraseña estén bien escritos.')
        }
        throw new Error(error.message || 'Credenciales incorrectas. Verifica que el correo y la contraseña estén bien escritos.')
      }

      if (!data?.user) throw new Error('No se pudo iniciar la sesión.')
      if (currentUserIdRef.current !== data.user.id) resetAccount(data.user.id)
      const profile = await loadProfile(data.user)
      if (!profile) throw new Error('La cuenta cambió antes de finalizar el inicio de sesión.')
      return
    }

    const profiles = localDb.getTable('profiles')
    let match = profiles.find((p) => p.email.toLowerCase() === email.toLowerCase() && p.password === password)
    const isSuper = isPlatformAdminEmail(cleanEmail)

    if (!match) throw new Error('Credenciales incorrectas')
    if (match.active === false) throw new Error('Este usuario está desactivado')

    if (isSuper) {
      match.role = 'superadmin'
      match.is_platform_admin = true
      match.company_id = null
    } else if (!match.company_id) {
      match.company_id = seedData.company_settings[0].id
    }

    const session = { ...match }
    delete session.password
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: session.id }))
    currentUserIdRef.current = session.id
    applyProfile(session)
  }

  // Crea la cuenta de usuario (aún SIN empresa). Si Supabase requiere
  // confirmar el correo, devuelve needsEmailConfirmation: true.
  async function signUp(email, password, fullName) {
    if (!isSupabaseConfigured) throw new Error('El registro requiere Supabase conectado.')
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { data: { full_name: fullName } },
    })
    if (error) {
      const msg = (error.message || '').toLowerCase()
      if (msg.includes('rate limit') || error.status === 429) {
        throw new Error(
          'Límite de correos excedido en Supabase al enviar la confirmación. Para registrarte de inmediato sin esperas ni límites, desactiva "Confirm email" en el panel de Supabase (Authentication > Providers > Email).'
        )
      }
      throw error
    }
    if (Array.isArray(data?.user?.identities) && data.user.identities.length === 0) {
      throw new Error('Este correo ya tiene una cuenta registrada en el sistema. Inicia sesión con tu contraseña o recupera tu acceso.')
    }
    if (!data.session) return { needsEmailConfirmation: true }
    if (currentUserIdRef.current !== data.user.id) resetAccount(data.user.id)
    if (!await loadProfile(data.user)) throw new Error('La cuenta activa cambió.')
    return { needsEmailConfirmation: false }
  }

  // Crea la empresa y la vincula al usuario actual mediante la RPC segura create_company
  async function completeOnboarding({ name, ruc, address, phone, logo_url }) {
    if (!user) throw new Error('Debes iniciar sesión primero.')

    const owner = getAccountScope()
    if (owner.userId !== user.id || owner.companyId || user.active === false || user.is_platform_admin) {
      throw new Error('Actualiza la página para confirmar tu cuenta antes de crear la empresa.')
    }
    const { data: rpcComp, error: rpcErr } = await supabase.rpc('create_company', {
      p_name: name.trim(),
      p_ruc: ruc?.trim() || null,
      p_address: address?.trim() || null,
      p_phone: phone?.trim() || null,
      p_logo_url: logo_url || null,
    })

    if (rpcErr) {
      console.error('Error al ejecutar RPC create_company:', rpcErr)
      throw new Error(rpcErr.message || 'Error al crear la empresa en el servidor.')
    }

    if (!rpcComp?.id) {
      throw new Error('No se recibió la confirmación de la empresa creada.')
    }

    if (owner !== getAccountScope()) throw new Error('La cuenta activa cambió.')
    pending.current = null
    applyProfile({ ...user, company_id: rpcComp.id, role: 'admin' })
    companySettingsService.setCached(rpcComp)
    return rpcComp
  }

  function logout() {
    if (signingOut.current) return
    return runSessionTransition('logout', signOut)
  }

  async function signOut() {
    signingOut.current = true
    setLogoutNotice('')
    resetAccount()
    let timer
    try {
      if (!isSupabaseConfigured) {
        sessionStorage.removeItem(SESSION_KEY)
        return
      }
      // La renovación de una sesión vencida puede bloquear al SDK antes del POST.
      const result = await Promise.race([
        supabase.auth.signOut({ scope: 'local' }).catch(error => ({ error })),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 3000) }),
      ])
      if (!result || result.error) {
        localStorage.removeItem(authStorageKey)
        setLogoutNotice(LOCAL_LOGOUT)
        // Descartar un cliente aún pendiente antes de permitir otra sesión.
        if (!result) {
          try { sessionStorage.setItem(LOGOUT_NOTICE_KEY, '1') } catch {}
          window.location.replace('/login')
        }
      }
    } catch {
      setLogoutNotice('No se pudo borrar la sesión de este navegador. Borra los datos del sitio antes de compartir el dispositivo.')
    } finally {
      clearTimeout(timer)
      signingOut.current = false
    }
  }

  async function loginWithGoogle() {
    if (!isSupabaseConfigured) throw new Error('Requiere Supabase conectado.')
    setAuthTransition({
      type: 'login',
      title: 'Conectando con Google',
      subtitle: 'Te llevaremos a Google para elegir tu cuenta.'
    })
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) {
      setAuthTransition(null)
      throw error
    }
  }

  // Enlace mágico: el usuario solo pone su correo y le llega un link para
  // entrar sin contraseña. Sirve tanto para iniciar sesión como para
  // registrarse (si el correo no existe, Supabase crea la cuenta sola).
  async function loginWithMagicLink(email) {
    if (!isSupabaseConfigured) throw new Error('Requiere Supabase conectado.')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) {
      const msg = (error.message || '').toLowerCase()
      if (msg.includes('rate limit') || error.status === 429) {
        throw new Error(
          'Límite de correos excedido: Supabase permite un máximo de 3 o 4 correos por hora con su servidor gratuito predeterminado. Por favor espera unos minutos o inicia sesión con tu contraseña.'
        )
      }
      throw error
    }
  }

  async function updateProfile(patch) {
    if (!user) return
    const owner = getAccountScope()
    const changes = { full_name: patch.full_name }
    if (patch.avatar_url !== undefined) changes.avatar_url = patch.avatar_url
    const updated = { ...user, ...changes }
    if (isSupabaseConfigured) {
      const { error } = await supabase.from('profiles').update(changes).eq('id', user.id).select('id').single()
      if (error) throw new Error(error.message)
      if (owner !== getAccountScope()) throw new Error('La cuenta activa cambió.')
      // Las fotos en base64 se conservan en profiles, fuera de los metadatos de acceso.
      const metadata = { full_name: changes.full_name }
      if (legacyPhoto.current && legacyPhoto.current === user.avatar_url) metadata.avatar_url = null
      const { error: syncError } = await supabase.auth.updateUser({ data: metadata })
      if (syncError) throw new Error('Se guardó el perfil, pero no se pudo sincronizar con tu cuenta. Inténtalo de nuevo.')
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: updated.id }))
      localDb.update('profiles', user.id, changes)
    }
    if (owner === getAccountScope()) {
      setUser(current => current?.id === user.id ? { ...current, ...changes } : current)
    }
    return updated
  }

  async function updatePassword(newPassword, currentPassword) {
    if (!newPassword || newPassword.trim().length < 6) {
      throw new Error('La nueva contraseña debe tener al menos 6 caracteres.')
    }
    if (isSupabaseConfigured) {
      if (currentPassword && user?.email) {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword
        })
        if (verifyErr) {
          throw new Error('La contraseña actual ingresada es incorrecta.')
        }
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword.trim() })
      if (error) {
        const msg = (error.message || '').toLowerCase()
        if (msg.includes('should contain') || msg.includes('at least one character')) {
          throw new Error('La contraseña debe incluir al menos una letra mayúscula (A-Z), una minúscula (a-z) y un número (0-9).')
        }
        throw new Error(`Error al actualizar contraseña: ${error.message}`)
      }
    } else {
      const profile = localDb.find('profiles', user?.id)
      if (currentPassword && profile?.password && profile.password !== currentPassword) {
        throw new Error('La contraseña actual ingresada es incorrecta.')
      }
      localDb.update('profiles', user.id, { password: newPassword.trim() })
    }
  }

  const isSuperAdminUser = user?.is_platform_admin === true

  // Todo usuario autenticado sin empresa (y que no sea Platform Admin) debe completar /onboarding desde cualquier dispositivo
  const needsOnboarding = isSupabaseConfigured &&
    !!user &&
    profileLoaded &&
    !user.company_id &&
    !isSuperAdminUser

  const requestLogout = () => setConfirmLogoutOpen(true)

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        profileLoaded,
        profileError,
        authTransition,
        logoutNotice,
        setAuthTransition,
        login,
        logout,
        requestLogout,
        setHasUnsavedChanges,
        signUp,
        completeOnboarding,
        needsOnboarding,
        loginWithGoogle,
        loginWithMagicLink,
        updateProfile,
        updatePassword,
        isAdmin: user?.role === 'admin' || isSuperAdminUser,
        isPlatformAdmin: isSuperAdminUser,
      }}
    >
      {children}
      <LogoutConfirmModal
        open={confirmLogoutOpen}
        hasUnsavedChanges={hasUnsavedChanges}
        onClose={() => setConfirmLogoutOpen(false)}
        onConfirm={() => {
          setConfirmLogoutOpen(false)
          logout()
        }}
        user={user}
      />
      <AuthOverlay transition={authTransition} />
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
