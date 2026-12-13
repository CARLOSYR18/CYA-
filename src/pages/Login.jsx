import { useState } from 'react'
import AccessVersion from '../components/ui/AccessVersion'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, Lock,
  Mail, MailCheck,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.25 21.37 7.34 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.97 0 12s.46 3.84 1.26 5.42l4.02-3.15z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.25 2.63 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
    </svg>
  )
}

export default function Login() {
  const { login, loginWithGoogle, loginWithMagicLink, logoutNotice } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null)
  const busy = pending !== null
  const withPassword = mode === 'password'

  function changeMode(next) {
    setMode(next)
    setShowPassword(false)
    setError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setPending('form')
    setError('')
    try {
      if (withPassword) {
        sessionStorage.removeItem('cya_is_new_signup')
        await login(email.trim(), password)
        navigate('/', { replace: true })
      } else {
        await loginWithMagicLink(email.trim())
        changeMode('sent')
      }
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión. Inténtalo de nuevo.')
    } finally {
      setPending(null)
    }
  }

  async function handleGoogleLogin() {
    if (busy) return
    setPending('google')
    setError('')
    try {
      await loginWithGoogle()
    } catch (err) {
      setError(err.message || 'No se pudo iniciar sesión con Google.')
      setPending(null)
    }
  }

  return (
    <div className="auth-always-light min-h-screen w-full relative flex flex-col items-center justify-start sm:justify-center p-4 py-6 sm:p-6 sm:py-8 font-sans overflow-x-hidden">
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/login-bg.jpg')" }}
      />
      <div className="login-photo-shade fixed inset-0 bg-slate-900/15" />

      <div className="relative z-20 mb-4 min-[1120px]:mb-0 min-[1120px]:absolute min-[1120px]:top-8 min-[1120px]:left-10 flex items-center justify-center sm:justify-start gap-3 shrink-0">
        <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full overflow-hidden shadow-md bg-black shrink-0 flex items-center justify-center ring-2 ring-white/90 border border-slate-300/80">
          <img
            src="/logo.png"
            alt=""
            className="w-full h-full object-cover"
          />
        </div>
        <div className="flex flex-col justify-center select-none">
          <div className="flex items-baseline gap-1.5">
            <span className="font-outfit text-2xl sm:text-[29px] font-extrabold tracking-tight text-slate-900 leading-none">
              CYA
            </span>
            <span className="font-outfit text-2xl sm:text-[29px] font-black tracking-tight text-blue-600 leading-none">
              STORE
            </span>
          </div>
          <span className="font-jakarta text-[9.5px] sm:text-[10.5px] font-bold text-slate-700 sm:text-slate-500 tracking-[0.2em] mt-1.5 uppercase leading-none">
            SOLUCIONES ERP PROFESIONALES
          </span>
        </div>
      </div>

      <main className="relative z-20 w-full max-w-[420px] bg-white rounded-2xl shadow-[0_20px_60px_-10px_rgba(11,32,62,0.35)] border border-slate-200/90 p-6 max-[360px]:px-4 sm:p-9 sm:my-auto shrink-0">
        {mode === 'sent' ? (
          <div role="status" className="space-y-4 text-center py-2">
            <MailCheck className="mx-auto text-emerald-600" size={38} aria-hidden="true" />
            <h1 className="font-outfit text-2xl font-bold text-slate-900">Enlace enviado</h1>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              Te enviamos un enlace a <strong>{email.trim()}</strong>. Ábrelo desde este dispositivo para iniciar sesión.
            </p>
          </div>
        ) : (
          <>
            <h1 className="font-outfit text-2xl sm:text-[26px] font-bold text-slate-900 text-center tracking-tight mb-6">
              {withPassword ? 'Iniciar Sesión' : 'Enlace Mágico'}
            </h1>
            <form onSubmit={handleSubmit} aria-busy={busy} className="space-y-4">
              {!withPassword && (
                <p className="text-xs text-slate-500 text-center leading-relaxed">
                  Ingresa tu correo y te enviaremos un enlace para entrar sin contraseña.
                </p>
              )}
              <div>
                <label htmlFor="login-email" className="block text-xs font-bold text-slate-700 mb-1.5">Correo Electrónico</label>
                <div className="relative">
                  <Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
                  <input
                    className="auth-input w-full h-11 border rounded-lg pl-10 pr-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B203E]/10"
                    type="email" id="login-email" name="email" required readOnly={busy}
                    placeholder="correo@empresa.com" autoComplete="username"
                    autoCapitalize="none" spellCheck={false}
                    value={email} onChange={event => setEmail(event.target.value)}
                  />
                </div>
              </div>
              {withPassword && (
                <>
                  <div>
                    <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 mb-1.5">Contraseña</label>
                    <div className="relative">
                      <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
                      <input
                        className="auth-input w-full h-11 border rounded-lg pl-10 pr-11 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B203E]/10"
                        type={showPassword ? 'text' : 'password'} id="login-password" name="password"
                        placeholder="Tu contraseña" autoComplete="current-password" required readOnly={busy}
                        value={password} onChange={event => setPassword(event.target.value)}
                      />
                      <button type="button" className="absolute right-0 inset-y-0 w-11 grid place-items-center text-slate-500 hover:text-slate-700"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        onClick={() => setShowPassword(!showPassword)}>
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <button type="button" className="text-[#18528C] hover:underline font-semibold py-2 -my-2"
                      disabled={busy} onClick={() => changeMode('help')}>
                      ¿Olvidó su contraseña?
                    </button>
                  </div>
                </>
              )}
              {mode === 'help' && (
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg">
                  El enlace te permite entrar sin cambiar tu contraseña. Si necesitas restablecerla, contacta al administrador de CYA Store.
                </p>
              )}
              {!error && !busy && logoutNotice && (
                <p role="status" className="text-xs text-amber-900 bg-amber-50 rounded-lg p-3">
                  {logoutNotice}
                </p>
              )}
              {error && (
                <div role="alert" className="flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                  <AlertCircle className="shrink-0" size={16} aria-hidden="true" /> {error}
                </div>
              )}
              <button type="submit" disabled={busy}
                className="w-full h-11 bg-[#0B203E] hover:bg-[#143258] active:scale-[0.99] text-white font-bold rounded-lg text-sm tracking-wider uppercase transition flex items-center justify-center gap-2 shadow-md shadow-[#0B203E]/25 disabled:opacity-60">
                {pending === 'form' ? (
                  <><Loader2 className="animate-spin" size={16} />{withPassword ? 'Iniciando sesión…' : 'Enviando…'}</>
                ) : withPassword ? 'Iniciar sesión' : 'Enviar enlace de acceso'}
              </button>
            </form>
          </>
        )}

        {withPassword ? (
          <>
            <div className="relative flex items-center justify-center my-4 py-1">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-medium text-slate-500 absolute">O continuar con</span>
            </div>
            <button type="button" onClick={handleGoogleLogin} disabled={busy}
              className="w-full h-11 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-lg border border-slate-300 text-sm transition flex items-center justify-center gap-2.5 shadow-xs disabled:opacity-60">
              {pending === 'google' ? <Loader2 size={18} className="animate-spin" /> : <GoogleIcon />}
              Continuar con Google
            </button>
            <div className="text-center mt-3">
              <button type="button" onClick={() => changeMode('link')} disabled={busy}
                className="text-xs text-slate-500 hover:underline py-2">
                ¿Prefieres sin contraseña? <span className="block sm:inline font-semibold text-[#0B203E]">Inicia sesión con un enlace mágico</span>
              </button>
            </div>
            <p className="text-center text-xs text-slate-500 mt-2 pt-3 border-t border-slate-100">
              ¿No tiene una cuenta? <Link to="/signup" className="text-[#0B203E] hover:underline font-bold py-2">Crear cuenta</Link>
            </p>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => changeMode('password')}
            className="flex items-center justify-center gap-1 mx-auto mt-4 py-2 text-xs text-[#0B203E] hover:underline font-bold">
            <ArrowLeft size={15} aria-hidden="true" /> Volver al inicio de sesión
          </button>
        )}
        <div className="mt-3"><AccessVersion /></div>
      </main>
    </div>
  )
}
