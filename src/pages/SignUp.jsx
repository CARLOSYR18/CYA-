import { getAccountScope } from '../lib/companyContext'
import AccountLayout from '../components/layout/AccountLayout'
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function SignUp() {
  const { signUp } = useAuth()
  const navigate = useNavigate()

  // Ensure sign up screen is ALWAYS 100% pure light mode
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

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [emailConfirmationRequired, setEmailConfirmationRequired] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const { needsEmailConfirmation } = await signUp(email, password, fullName)
      if (needsEmailConfirmation) {
        setEmailConfirmationRequired(true)
      } else {
        sessionStorage.setItem('cya_is_new_signup', 'true')
        navigate('/onboarding')
      }
    } catch (err) {
      const msg = (err.message || '').toLowerCase()
      if (msg.includes('rate limit') || err.status === 429) {
        setError(
          'Límite de correos excedido en Supabase al intentar enviar la verificación. Desactiva "Confirm email" en Supabase (Authentication > Providers > Email) para permitir registros instantáneos sin este bloqueo.'
        )
      } else {
        setError(err.message || 'Error al registrar la cuenta. Intente nuevamente.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <AccountLayout>
      <div className="account-form">
        <h1 className="font-outfit text-2xl sm:text-[26px] font-bold text-slate-900 text-center tracking-tight mb-2">
          Crear Cuenta
        </h1>
        <p className="text-xs text-slate-500 text-center mb-6">
          Comienza a gestionar tu negocio de manera inteligente
        </p>

        {emailConfirmationRequired ? (
          <div className="space-y-5 text-center py-2">
            <div className="w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center mx-auto text-emerald-600 ring-8 ring-emerald-50/50">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">¡Registro exitoso!</h2>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Revisa tu correo para confirmar tu cuenta, luego inicia sesión.
              </p>
            </div>
            <Link
              to="/login"
              className="w-full h-11 bg-[#087568] hover:bg-[#086457] text-white font-bold rounded-lg text-xs sm:text-sm tracking-wider uppercase transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-[#087568]/25"
            >
              Ir a Iniciar Sesión
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name field */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nombre Completo
              </label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <User size={17} />
                </div>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Juan Pérez"
                  className="auth-input w-full h-11 bg-white border border-slate-300 focus:border-[#087568] rounded-lg pl-10 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087568]/10 transition"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#cbd5e1' }}
                  autoFocus
                />
              </div>
            </div>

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
                  placeholder="correo@empresa.com"
                  className="auth-input w-full h-11 bg-white border border-slate-300 focus:border-[#087568] rounded-lg pl-10 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087568]/10 transition"
                  style={{ backgroundColor: '#ffffff', color: '#0f172a', borderColor: '#cbd5e1' }}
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
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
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
                  <span>REGISTRANDO…</span>
                </>
              ) : (
                <span>REGISTRARSE</span>
              )}
            </button>

            {/* Back to Login Link */}
            <p className="text-center text-[11px] text-slate-500 pt-2">
              ¿Ya tiene una cuenta?{' '}
              <Link
                to="/login"
                className="text-[#087568] hover:underline font-bold cursor-pointer"
              >
                Iniciar sesión
              </Link>
            </p>
          </form>
        )}
      </div>
    </AccountLayout>
  )
}
