import { getAccountScope } from '../lib/companyContext'
import AccountLayout from '../components/layout/AccountLayout'
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  Sparkles,
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login, loginWithGoogle, loginWithMagicLink } = useAuth()
  const navigate = useNavigate()

  // Ensure login screen is ALWAYS 100% pure light mode (eliminates dark mode inheritance)
  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('dark')
    document.body.classList.remove('dark')

    const observer = new MutationObserver(() => {
      if (root.classList.contains('dark')) {
        root.classList.remove('dark')
      }
      if (document.body.classList.contains('dark')) {
        document.body.classList.remove('dark')
      }
    })
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })

    return () => {
      observer.disconnect()
      try {
        const { userId } = getAccountScope()
        if (localStorage.getItem(userId ? 'theme:' + userId : 'theme') === 'dark') {
          root.classList.add('dark')
        }
      } catch {}
    }
  }, [])

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [activeRole, setActiveRole] = useState(null)

  // Magic link state
  const [magicLinkMode, setMagicLinkMode] = useState(false)
  const [magicLinkSent, setMagicLinkSent] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      sessionStorage.removeItem('cya_is_new_signup')
      await login(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message || 'Credenciales incorrectas. Verifique correo y contraseña.')
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleLogin() {
    setError('')
    setGoogleLoading(true)
    try {
      await loginWithGoogle()
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión con Google')
      setGoogleLoading(false)
    }
  }

  async function handleMagicLinkSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim()) {
      setError('Por favor ingrese su correo electrónico')
      return
    }
    setLoading(true)
    try {
      await loginWithMagicLink(email.trim())
      setMagicLinkSent(true)
    } catch (err) {
      const msg = (err.message || '').toLowerCase()
      if (msg.includes('rate limit') || err.status === 429) {
        setError(
          'Límite de correos excedido: Supabase permite solo 3 o 4 correos por hora con su servidor gratuito predeterminado. Por favor espera unos minutos o inicia sesión con tu contraseña.'
        )
      } else {
        setError(err.message || 'No se pudo enviar el enlace de acceso')
      }
    } finally {
      setLoading(false)
    }
  }

  function fillCredentials(type) {
    setActiveRole(type)
    setError('')
    setMagicLinkMode(false)
    setMagicLinkSent(false)
    if (type === 'admin') {
      setEmail('admin@demo.com')
      setPassword('admin123')
    } else {
      setEmail('empleado@demo.com')
      setPassword('empleado123')
    }
  }

  return (
    <AccountLayout>
      <div className="account-form">

        {/* Title */}
        <h1 className="font-outfit text-2xl sm:text-[26px] font-bold text-slate-900 text-center tracking-tight mb-6">
          {magicLinkMode ? 'Enlace Mágico' : 'Iniciar Sesión'}
        </h1>

        {magicLinkMode ? (
          /* ─── Magic Link Mode ─── */
          magicLinkSent ? (
            <div className="space-y-4 text-center py-2">
              <div className="w-13 h-13 bg-emerald-50 rounded-full flex items-center justify-center mx-auto text-emerald-600 ring-8 ring-emerald-50/50">
                <CheckCircle2 size={30} />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Enlace enviado</h2>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Te enviamos un enlace a <strong className="text-slate-800">{email}</strong>. Ábrelo desde este mismo dispositivo para iniciar sesión.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMagicLinkMode(false)
                  setMagicLinkSent(false)
                  setError('')
                }}
                className="text-xs text-[#087568] hover:underline font-bold cursor-pointer inline-flex items-center gap-1 pt-2"
              >
                ‹ Volver a iniciar sesión con contraseña
              </button>
            </div>
          ) : (
            <form onSubmit={handleMagicLinkSubmit} className="space-y-4">
              <p className="text-xs text-slate-500 text-center -mt-2 mb-2">
                Ingresa tu correo y te enviaremos un link para entrar sin contraseña.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Correo Electrónico
                </label>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                    <Mail size={17} />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="correo@empresa.com"
                    className="auth-input w-full h-11 bg-white border border-slate-300 focus:border-[#087568] rounded-lg pl-10 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087568]/10 transition"
                    style={{ backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#cbd5e1' }}
                    autoFocus
                  />
                </div>
              </div>

              {/* Error Banner */}
              {error && (
                <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  <AlertCircle size={15} className="shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 bg-[#087568] hover:bg-[#086457] active:scale-[0.99] text-white font-bold rounded-lg text-xs sm:text-sm tracking-wider uppercase transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-[#087568]/25 cursor-pointer disabled:opacity-60 mt-2"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-white" />
                    <span>ENVIANDO ENLACE…</span>
                  </>
                ) : (
                  <span>Enviar enlace de acceso</span>
                )}
              </button>

              {/* Return to Password Login Link */}
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMagicLinkMode(false)
                    setError('')
                  }}
                  className="text-xs text-[#087568] hover:underline font-bold cursor-pointer"
                >
                  ‹ Volver a iniciar sesión con contraseña
                </button>
              </div>
            </form>
          )
        ) : (
          /* ─── Standard Password Login Form ─── */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email field */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Correo Electrónico
              </label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <Mail size={17} />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ingrese su correo corporativo"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  className="auth-input w-full h-11 bg-white border border-slate-300 focus:border-[#087568] rounded-lg pl-10 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087568]/10 transition"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#cbd5e1' }}
                  autoFocus
                />
              </div>
            </div>

            {/* Password field */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <Lock size={17} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingrese su contraseña"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  className="auth-input w-full h-11 bg-white border border-slate-300 focus:border-[#087568] rounded-lg pl-10 pr-10 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087568]/10 transition"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#cbd5e1' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition p-1 cursor-pointer"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {/* Remember Me & Forgot Password row */}
            <div className="flex items-center justify-between text-xs text-slate-600 pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none font-medium">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded text-[#087568] border-slate-300 focus:ring-[#087568] cursor-pointer accent-[#087568]"
                />
                <span>Mantenerme conectado</span>
              </label>
              <button
                type="button"
                onClick={() => alert('Para restablecer su contraseña, contacte al Administrador de CYA STORE.')}
                className="text-[#087568] hover:underline font-semibold cursor-pointer"
              >
                ¿Olvidó su contraseña?
              </button>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                <AlertCircle size={15} className="shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-[#087568] hover:bg-[#086457] active:scale-[0.99] text-white font-bold rounded-lg text-xs sm:text-sm tracking-wider uppercase transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-[#087568]/25 cursor-pointer disabled:opacity-60 mt-2"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin text-white" />
                  <span>INICIANDO SESIÓN…</span>
                </>
              ) : (
                <span>INICIAR SESIÓN</span>
              )}
            </button>

            {/* Divider */}
            <div className="relative flex items-center justify-center my-4 py-1">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-medium text-slate-400 select-none absolute">
                O continuar con:
              </span>
            </div>

            {/* Google Login (Full Width) */}
            <div>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleLoading}
                className="w-full h-11 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-700 font-semibold rounded-lg border border-slate-300 text-xs sm:text-sm transition-all flex items-center justify-center gap-2.5 shadow-xs cursor-pointer disabled:opacity-60"
              >
                {googleLoading ? (
                  <Loader2 size={18} className="animate-spin text-slate-600" />
                ) : (
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.25 21.37 7.34 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.97 0 12s.46 3.84 1.26 5.42l4.02-3.15z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.25 2.63 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
                  </svg>
                )}
                <span>Continuar con Google</span>
              </button>
            </div>

            {/* Magic link prompt */}
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setMagicLinkMode(true)
                  setError('')
                }}
                className="text-[11px] text-slate-500 hover:text-[#087568] hover:underline cursor-pointer"
              >
                ¿Prefieres sin contraseña? <span className="font-semibold text-[#087568]">Inicia sesión con un enlace mágico</span>
              </button>
            </div>

            {/* Bottom Card Helper Link */}
            <p className="text-center text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              ¿No tiene una cuenta?{' '}
              <Link
                to="/signup"
                className="text-[#087568] hover:underline font-bold cursor-pointer"
              >
                Crear cuenta
              </Link>
            </p>
          </form>
        )}
      </div>

      <div className="account-demo">
        <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[11px]">
          <Sparkles size={13} className="text-amber-500" />
          <span>Acceso Rápido:</span>
        </div>
        <button
          type="button"
          onClick={() => fillCredentials('admin')}
          className={`px-2.5 py-1 rounded-lg font-bold text-xs transition cursor-pointer ${
            activeRole === 'admin'
              ? 'bg-[#087568] text-white shadow-xs'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          👑 Admin
        </button>
        <button
          type="button"
          onClick={() => fillCredentials('empleado')}
          className={`px-2.5 py-1 rounded-lg font-bold text-xs transition cursor-pointer ${
            activeRole === 'empleado'
              ? 'bg-[#087568] text-white shadow-xs'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          💼 Vendedor
        </button>
      </div>

    </AccountLayout>
  )
}
