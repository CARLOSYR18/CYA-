import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import {
  ArrowLeft, UserCog, ShieldCheck, User, Mail, Lock, Key,
  Eye, EyeOff, Check, AlertCircle, Sparkles, Crown, ArrowRight,
  ShieldAlert, CheckCircle2, Building2, ToggleLeft, ToggleRight, X,
  Shield, CheckCircle, RefreshCw, Smartphone, Layers
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import { useFormLeaveGuard } from '../hooks/useFormLeaveGuard'
import { usersService } from '../services/usersService'
import { companySettingsService } from '../services/companySettingsService'
import { getLimits } from '../lib/planLimits'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { isPlatformAdminEmail } from '../lib/superAdmin'

const AVATAR_PALETTES = [
  { bg: 'from-blue-600 to-indigo-700', text: 'text-white' },
  { bg: 'from-emerald-600 to-teal-700', text: 'text-white' },
  { bg: 'from-violet-600 to-purple-700', text: 'text-white' },
  { bg: 'from-amber-500 to-orange-600', text: 'text-white' },
  { bg: 'from-rose-500 to-pink-600', text: 'text-white' },
  { bg: 'from-cyan-600 to-blue-600', text: 'text-white' },
]

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}

export default function NewUser() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEditing = Boolean(id)

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'empleado',
    active: true
  })

  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [originalUser, setOriginalUser] = useState(null)

  // 3-Step processing overlay
  const [isProcessing, setIsProcessing] = useState(false)
  const [processingStep, setProcessingStep] = useState(0) // 1: 35%, 2: 75%, 3: 100%

  // Plan limits & email validation
  const [limitReached, setLimitReached] = useState(false)
  const [limitMsg, setLimitMsg] = useState('')
  const [companyInfo, setCompanyInfo] = useState(null)
  const [allUsersCount, setAllUsersCount] = useState(0)
  const [existingUsers, setExistingUsers] = useState([])
  const [emailCheck, setEmailCheck] = useState({ status: 'idle', message: '' })

  // Detección de cambios sin guardar en el usuario
  const isDirty = useMemo(() => {
    if (isProcessing) return false
    if (!isEditing) {
      return Boolean(form.full_name.trim() || form.email.trim() || form.password.trim())
    }
    if (!originalUser) return false
    return (
      form.full_name !== (originalUser.full_name || '') ||
      form.email !== (originalUser.email || '') ||
      form.role !== (originalUser.role || 'empleado') ||
      Boolean(form.password.trim())
    )
  }, [isProcessing, isEditing, form, originalUser])

  const { requestLeave, DiscardModalComponent } = useFormLeaveGuard({
    isDirty,
    defaultRedirectUrl: '/usuarios',
    modalTitle: isEditing ? '¿Descartar cambios del usuario?' : '¿Descartar nuevo usuario?',
    modalDescription: 'Tienes datos ingresados para este colaborador. Si sales ahora o recargas la pantalla, la cuenta o cambios no se guardarán.'
  })

  useEffect(() => {
    async function initData() {
      setLoading(true)
      try {
        const [usersList, company] = await Promise.all([
          usersService.list().catch(() => []),
          companySettingsService.get().catch(() => null)
        ])

        setAllUsersCount((usersList || []).length)
        setExistingUsers(usersList || [])
        setCompanyInfo(company)

        if (!isEditing) {
          const limits = getLimits(company)
          if ((usersList || []).length >= limits.maxUsers) {
            setLimitReached(true)
            setLimitMsg(`Has alcanzado el límite de tu plan (${limits.maxUsers} usuario). Actualiza a Pro para registrar a tu equipo completo.`)
          }
        } else {
          const current = (usersList || []).find((u) => String(u.id) === String(id))
          if (current) {
            setOriginalUser(current)
            setForm({
              full_name: current.full_name || '',
              email: current.email || '',
              password: '',
              role: current.role || 'empleado',
              active: current.active !== false
            })
          } else {
            setError('No se encontró el usuario solicitado.')
          }
        }
      } catch (err) {
        console.error('Error cargando datos de usuario:', err)
        setError('Error al conectar con la base de datos.')
      } finally {
        setLoading(false)
      }
    }

    initData()
  }, [id, isEditing])

  // Validación en tiempo real de correo: bloquea cuentas ya creadas y Super Admin
  useEffect(() => {
    if (isEditing) {
      setEmailCheck({ status: 'idle', message: '' })
      return
    }

    const cleanEmail = form.email.trim().toLowerCase()
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailCheck({ status: 'idle', message: '' })
      return
    }

    if (isPlatformAdminEmail(cleanEmail)) {
      setEmailCheck({
        status: 'blocked',
        message: 'Este correo pertenece al Administrador Principal de la plataforma (Super Admin) y no puede registrarse como colaborador.'
      })
      return
    }

    const duplicateInCompany = existingUsers.some(
      (u) => u?.email && u.email.toLowerCase().trim() === cleanEmail
    )
    if (duplicateInCompany) {
      setEmailCheck({
        status: 'blocked',
        message: `El correo "${cleanEmail}" ya está registrado en tu empresa.`
      })
      return
    }

    let cancelled = false
    setEmailCheck({ status: 'checking', message: '' })

    const timer = setTimeout(async () => {
      try {
        const res = await usersService.checkEmailAvailability(cleanEmail)
        if (cancelled) return
        if (!res.available) {
          setEmailCheck({ status: 'blocked', message: res.message })
        } else if (!res.fallbackOnly) {
          setEmailCheck({ status: 'available', message: 'Correo disponible para registrar nuevo colaborador.' })
        } else {
          setEmailCheck({ status: 'idle', message: '' })
        }
      } catch {
        if (!cancelled) setEmailCheck({ status: 'idle', message: '' })
      }
    }, 350)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [form.email, isEditing, existingUsers])

  const avatarStyle = useMemo(() => {
    const hash = (form.full_name || 'U').split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
    return AVATAR_PALETTES[hash % AVATAR_PALETTES.length]
  }, [form.full_name])

  const pwd = form.password || ''
  const hasMinLength = pwd.length >= 6
  const hasLower = /[a-z]/.test(pwd)
  const hasUpper = /[A-Z]/.test(pwd)
  const hasNumber = /[0-9]/.test(pwd)
  const isPwdValid = hasMinLength && hasLower && hasUpper && hasNumber

  const isEmailValid = useMemo(() => {
    const clean = form.email.trim().toLowerCase()
    return Boolean(
      clean &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) &&
      emailCheck.status !== 'blocked' &&
      !isPlatformAdminEmail(clean)
    )
  }, [form.email, emailCheck.status])

  const validations = useMemo(() => [
    { label: 'Nombre de colaborador registrado (mín. 3 caracteres)', valid: form.full_name.trim().length >= 3 },
    { label: 'Correo corporativo verificado y disponible', valid: isEmailValid },
    { label: isEditing ? 'Credenciales de acceso configuradas' : 'Contraseña de alta seguridad (Mayús, Minús, Núm)', valid: isEditing ? true : isPwdValid },
    { label: `Privilegio RBAC asignado (${form.role === 'admin' ? 'Administrador' : 'Empleado'})`, valid: Boolean(form.role) },
    { label: 'Sincronización instantánea con accesos ERP', valid: true }
  ], [form.full_name, isEmailValid, isEditing, isPwdValid, form.role])

  const validationsCount = validations.filter((v) => v.valid).length

  // Global keyboard shortcuts (F2: Guardar, Esc: Cancelar)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        if (!isProcessing) {
          handleSubmit(e)
        }
      } else if (e.key === 'Escape') {
        if (!isProcessing) {
          requestLeave('/usuarios')
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleSubmit, isProcessing, requestLeave])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    const cleanName = form.full_name.trim()
    const cleanEmail = form.email.trim()

    if (!cleanName) {
      setError('El nombre completo es obligatorio.')
      return
    }

    if (!cleanEmail) {
      setError('El correo electrónico es obligatorio.')
      return
    }

    if (isPlatformAdminEmail(cleanEmail)) {
      setError('PROTECCIÓN DE SEGURIDAD: El correo ingresado pertenece a la Administración General de la Plataforma (Super Admin). No se puede registrar ni asignar como colaborador de ninguna empresa.')
      return
    }

    if (!isEditing) {
      const check = await usersService.checkEmailAvailability(cleanEmail)
      if (!check.available) {
        setEmailCheck({ status: 'blocked', message: check.message })
        setError(check.message)
        return
      }

      const pwd = form.password?.trim() || ''
      if (pwd.length < 6) {
        setError('La contraseña debe tener mínimo 6 caracteres.')
        return
      }
      if (!/[a-z]/.test(pwd) || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd)) {
        setError('La contraseña debe incluir al menos una letra minúscula, una mayúscula y un número (ejemplo: Carlos123).')
        return
      }
    }

    setIsProcessing(true)
    setProcessingStep(1) // 35%

    try {
      await new Promise((r) => setTimeout(r, 380))
      setProcessingStep(2) // 75%

      if (isEditing) {
        const patch = {
          full_name: cleanName,
          email: cleanEmail,
          role: form.role,
          active: form.active
        }
        if (form.password.trim()) {
          patch.password = form.password.trim()
        }
        await usersService.update(id, patch)
      } else {
        await usersService.create({
          full_name: cleanName,
          email: cleanEmail,
          password: form.password.trim(),
          role: form.role,
          active: form.active
        })
      }

      setProcessingStep(3) // 100%
      await new Promise((r) => setTimeout(r, 450))

      setIsProcessing(false)
      navigate('/usuarios', {
        state: {
          created: !isEditing,
          updated: isEditing,
          userName: cleanName
        }
      })
    } catch (err) {
      setIsProcessing(false)
      setProcessingStep(0)
      console.error(err)
      setError(err.message || 'No se pudo guardar la información del usuario.')
    }
  }

  return (
    <AppLayout title={isEditing ? 'Modificar Usuario' : 'Nuevo Usuario'}>
      <div className="space-y-4 max-w-6xl mx-auto pb-32 sm:pb-40 animate-fade-in">

        {/* ═════════════════════════════════════════════════════════
            0. COMPACT BREADCRUMB & TOP HEADER BAR (EXECUTIVE STANDARD)
           ═════════════════════════════════════════════════════════ */}
        <div className="bg-white dark:bg-[#141417] p-3.5 sm:p-4 rounded-xl border border-slate-200/90 dark:border-zinc-800/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => requestLeave('/usuarios')}
              className="w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-slate-200/80 dark:border-zinc-700 text-slate-600 dark:text-zinc-200 flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-2xs"
              title="Volver a Usuarios (Esc)"
            >
              <ArrowLeft size={16} />
            </button>
            <div>
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                <span className="hover:text-[#1B4FD8] cursor-pointer" onClick={() => requestLeave('/usuarios')}>
                  ADMINISTRACIÓN
                </span>
                <span>/</span>
                <span className="hover:text-[#1B4FD8] cursor-pointer" onClick={() => requestLeave('/usuarios')}>
                  EQUIPO & ROLES
                </span>
                <span>/</span>
                <span className="text-[#1B4FD8] dark:text-blue-400">
                  {isEditing ? 'FICHA DE COLABORADOR' : 'NUEVO REGISTRO'}
                </span>
              </div>
              <div className="flex items-center gap-2.5 mt-0.5">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight leading-none">
                  {isEditing ? `Editar: ${originalUser?.full_name || form.full_name}` : 'Registrar Nuevo Usuario'}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/40">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1B4FD8]" />
                  CONTROL RBAC
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => requestLeave('/usuarios')}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancelar <span className="hidden sm:inline">[Esc]</span>
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={
                isProcessing ||
                !form.full_name.trim() ||
                !form.email.trim() ||
                limitReached ||
                isPlatformAdminEmail(form.email) ||
                emailCheck.status === 'blocked' ||
                emailCheck.status === 'checking'
              }
              className="px-4 py-2 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-600/25 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check size={15} strokeWidth={2.5} />
              <span className="sm:hidden">{isEditing ? 'Guardar' : 'Crear'}</span>
              <span className="hidden sm:inline">{isEditing ? 'Guardar Cambios' : 'Guardar y Registrar'}</span>
              <kbd className="hidden sm:inline px-1 py-0.5 rounded bg-blue-700/60 text-[10px] font-mono">F2</kbd>
            </button>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            PLAN LIMIT NOTICE (IF LIMIT REACHED ON FREE PLAN)
           ═════════════════════════════════════════════════════════ */}
        {limitReached && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-900 dark:text-amber-300 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Crown size={18} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-semibold">{limitMsg}</span>
            </div>
            <Link
              to="/planes"
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors shrink-0"
            >
              <Sparkles size={13} />
              <span>Ver Planes Pro</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            ERROR NOTIFICATION
           ═════════════════════════════════════════════════════════ */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 text-xs flex items-center justify-between gap-2.5 shadow-xs animate-slide-up">
            <div className="flex items-center gap-2.5">
              <AlertCircle size={16} className="shrink-0 text-rose-600 dark:text-rose-400" />
              <span className="font-semibold">{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError('')}
              className="text-rose-400 hover:text-rose-700 p-1 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            MAIN FORM: 2-COLUMN SENIOR ENTERPRISE LAYOUT
           ═════════════════════════════════════════════════════════ */}
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

            {/* ─── LEFT COLUMN: CREDENTIALS & PERMISSIONS (7 COLS) ─── */}
            <div className="lg:col-span-7 space-y-4">

              {/* CARD 1: PERSONAL & LOGIN CREDENTIALS */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#1B4FD8] dark:text-blue-400 flex items-center justify-center shrink-0">
                      <User size={15} />
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      1. Datos Personales y Credenciales
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium">Campos obligatorios *</span>
                </div>

                <div className="space-y-3">
                  {/* Full Name */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      Nombre Completo del Colaborador <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.full_name}
                      onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                      placeholder="Ej: Lucía Fernández Ramos"
                      required
                      autoFocus
                      className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1B4FD8] focus:bg-white dark:focus:bg-zinc-900 font-medium transition-all"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      Correo Electrónico (Usuario de Inicio de Sesión) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      value={form.email}
                      disabled={isSupabaseConfigured && isEditing}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="Ej: lucia.fernandez@empresa.com"
                      required
                      className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1B4FD8] focus:bg-white dark:focus:bg-zinc-900 font-mono font-medium transition-all disabled:opacity-50"
                    />
                    {(isPlatformAdminEmail(form.email) || emailCheck.status === 'blocked') && (
                      <div className="mt-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-red-700 dark:text-red-300 text-xs flex items-start gap-2.5 animate-fade-in">
                        <ShieldAlert size={16} className="shrink-0 text-red-600 dark:text-red-400 mt-0.5" />
                        <div>
                          <p className="font-bold">
                            {isPlatformAdminEmail(form.email)
                              ? 'Cuenta de Super Administrador de la Plataforma'
                              : 'Cuenta ya registrada — Registro bloqueado'}
                          </p>
                          <p className="text-[11px] mt-0.5 text-red-600/90 dark:text-red-300/80">
                            {emailCheck.message || 'Este correo administra el sistema global SaaS y maneja los planes de todas las empresas. No puede ser registrado como colaborador ni pertenecer a una empresa individual.'}
                          </p>
                        </div>
                      </div>
                    )}
                    {!isEditing && emailCheck.status === 'checking' && (
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                        <RefreshCw size={12} className="animate-spin" />
                        Verificando si el correo ya tiene cuenta creada…
                      </p>
                    )}
                    {!isEditing && emailCheck.status === 'available' && (
                      <p className="mt-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 size={13} />
                        {emailCheck.message}
                      </p>
                    )}
                  </div>

                  {/* Password */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                      {isEditing ? 'Nueva Contraseña (Dejar vacío para no modificar)' : (
                        <>
                          Contraseña de Acceso <span className="text-rose-500">*</span>
                        </>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        placeholder={isEditing ? '••••••••' : 'Mínimo 6 caracteres'}
                        required={!isEditing}
                        minLength={6}
                        className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200/80 dark:border-zinc-700 rounded-xl pl-3.5 pr-10 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1B4FD8] focus:bg-white dark:focus:bg-zinc-900 font-mono transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300 cursor-pointer"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    {!isEditing && (
                      <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold text-slate-700 dark:text-zinc-200 uppercase tracking-wider">
                            Requisitos de Contraseña
                          </span>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                            isPwdValid
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                          }`}>
                            {isPwdValid ? '✓ Contraseña segura' : 'Faltan requisitos'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                          <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-400 dark:text-zinc-500'}`}>
                            <span className="font-mono">{hasMinLength ? '✓' : '○'}</span>
                            <span>Mínimo 6 caracteres</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasUpper ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-400 dark:text-zinc-500'}`}>
                            <span className="font-mono">{hasUpper ? '✓' : '○'}</span>
                            <span>1 Mayúscula (A-Z)</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasLower ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-400 dark:text-zinc-500'}`}>
                            <span className="font-mono">{hasLower ? '✓' : '○'}</span>
                            <span>1 Minúscula (a-z)</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-slate-400 dark:text-zinc-500'}`}>
                            <span className="font-mono">{hasNumber ? '✓' : '○'}</span>
                            <span>1 Número (0-9)</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* CARD 2: ROLES & PRIVILEGES */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#1B4FD8] dark:text-blue-400 flex items-center justify-center shrink-0">
                      <ShieldCheck size={15} />
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      2. Nivel de Acceso y Privilegios
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#1B4FD8] dark:text-blue-400">
                    {form.role === 'admin' ? 'Control Total' : 'Operativo / Ventas'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* ADMIN ROLE CARD */}
                  <div
                    onClick={() => setForm({ ...form, role: 'admin' })}
                    className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                      form.role === 'admin'
                        ? 'border-[#1B4FD8] bg-blue-50/50 dark:bg-blue-950/20 shadow-xs ring-1 ring-[#1B4FD8]'
                        : 'border-slate-200/80 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/40 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-[#1B4FD8] dark:text-blue-400 flex items-center justify-center">
                          <ShieldCheck size={18} />
                        </div>
                        <input
                          type="radio"
                          name="role"
                          checked={form.role === 'admin'}
                          onChange={() => setForm({ ...form, role: 'admin' })}
                          className="w-4 h-4 text-[#1B4FD8] cursor-pointer"
                        />
                      </div>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">
                        Administrador
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                        Control total: ventas, compras, kardex, edición de catálogo, finanzas y usuarios.
                      </p>
                    </div>
                    <div className="pt-2 mt-2 border-t border-slate-200/60 dark:border-zinc-700/60 text-[10px] font-bold uppercase tracking-wider text-[#1B4FD8] dark:text-blue-400">
                      Dueño de Empresa
                    </div>
                  </div>

                  {/* EMPLEADO ROLE CARD */}
                  <div
                    onClick={() => setForm({ ...form, role: 'empleado' })}
                    className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                      form.role === 'empleado'
                        ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20 shadow-xs ring-1 ring-purple-600'
                        : 'border-slate-200/80 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/40 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                          <User size={18} />
                        </div>
                        <input
                          type="radio"
                          name="role"
                          checked={form.role === 'empleado'}
                          onChange={() => setForm({ ...form, role: 'empleado' })}
                          className="w-4 h-4 text-purple-600 cursor-pointer"
                        />
                      </div>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">
                        Empleado / Vendedor
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                        Operación diaria: ventas, caja POS, clientes y consulta de inventario.
                      </p>
                    </div>
                    <div className="pt-2 mt-2 border-t border-slate-200/60 dark:border-zinc-700/60 text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                      Punto de Venta
                    </div>
                  </div>
                </div>

                {/* ACCOUNT ACTIVE SWITCH */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-xs text-slate-800 dark:text-zinc-200">
                      Estado de Habilitación
                    </p>
                    <p className="text-[10.5px] text-slate-400">
                      Los usuarios inactivos no pueden ingresar al ERP.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setForm({ ...form, active: !form.active })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      form.active
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700'
                    }`}
                  >
                    {form.active ? <ToggleRight size={17} className="text-emerald-600" /> : <ToggleLeft size={17} className="text-slate-400" />}
                    <span>{form.active ? 'Activo' : 'Inactivo'}</span>
                  </button>
                </div>
              </div>

            </div>

            {/* ─── RIGHT COLUMN: LIVE REPLICA CARD & ACTIONS (5 COLS) ─── */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">

              {/* CARD 1: LIVE USER BADGE PREVIEW */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <Sparkles size={15} className="text-[#1B4FD8] dark:text-blue-400" />
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      Ficha de Usuario en Vivo
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> EN VIVO
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-snug">
                  Así se visualizará la tarjeta del colaborador en tu equipo:
                </p>

                {/* THE MOCK CARD */}
                <div className="bg-gradient-to-b from-white to-slate-50/60 dark:from-[#18181c] dark:to-[#121215] rounded-xl border border-slate-200/90 dark:border-zinc-700/80 p-4 shadow-2xs space-y-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-12 h-12 min-w-[48px] min-h-[48px] max-w-[48px] max-h-[48px] rounded-xl bg-gradient-to-br ${avatarStyle.bg} flex items-center justify-center font-black text-base text-white shrink-0 shadow-xs`}
                    >
                      {getInitials(form.full_name || 'US')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base leading-snug truncate">
                        {form.full_name.trim() || 'Nombre del Colaborador'}
                      </h4>
                      <p className="text-xs text-slate-400 font-mono truncate">
                        {form.email.trim() || 'correo@ejemplo.com'}
                      </p>
                    </div>
                  </div>

                  {/* Role and Status pill */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                    <div>
                      {form.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800">
                          <ShieldCheck size={13} /> Administrador
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-black bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800">
                          <User size={13} /> Empleado
                        </span>
                      )}
                    </div>

                    <div>
                      {form.active ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-600 dark:text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400">
                          <span className="w-2 h-2 rounded-full bg-slate-400" />
                          Inactivo
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* PLAN CAPACITY STRIP */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/40 border border-slate-200/60 dark:border-zinc-700/60 flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <Building2 size={14} className="text-[#1B4FD8] dark:text-blue-400" /> Capacidad en Plan
                  </span>
                  <span className="font-mono font-black text-[#1B4FD8] dark:text-blue-400">
                    {allUsersCount} {allUsersCount === 1 ? 'registrado' : 'registrados'}
                  </span>
                </div>
              </div>

              {/* CARD 2: VALIDACIÓN DE ALTA & CHECKLIST */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-[#1B4FD8] dark:text-blue-400" />
                    <h4 className="text-xs font-bold text-slate-800 dark:text-zinc-200">
                      Validación de Registro
                    </h4>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#1B4FD8] dark:text-blue-400">
                    {validationsCount}/5 Completado
                  </span>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[#1B4FD8] h-full transition-all duration-300 rounded-full"
                    style={{ width: `${(validationsCount / 5) * 100}%` }}
                  />
                </div>

                <div className="space-y-2 text-[11px]">
                  {validations.map((v, i) => (
                    <div key={i} className="flex items-center gap-2">
                      {v.valid ? (
                        <Check size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 stroke-[3]" />
                      ) : (
                        <span className="w-3 h-3 rounded-full border border-slate-300 dark:border-zinc-600 shrink-0" />
                      )}
                      <span className={v.valid ? 'text-slate-700 dark:text-zinc-300 font-medium' : 'text-slate-400 dark:text-zinc-500'}>
                        {v.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* CARD 3: ACTION BUTTONS */}
              <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs space-y-2.5">
                <button
                  type="submit"
                  disabled={
                    isProcessing ||
                    !form.full_name.trim() ||
                    !form.email.trim() ||
                    limitReached ||
                    isPlatformAdminEmail(form.email) ||
                    emailCheck.status === 'blocked' ||
                    emailCheck.status === 'checking'
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] active:scale-95 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm shadow-blue-600/25 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" />
                      <span>Sincronizando cuenta...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} strokeWidth={2.5} />
                      <span>{isEditing ? 'Guardar Modificaciones' : 'Registrar Usuario'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => requestLeave('/usuarios')}
                  className="w-full py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
                >
                  Cancelar y Regresar
                </button>

                <p className="text-[10px] text-center text-slate-400 flex items-center justify-center gap-1.5 font-medium pt-1">
                  <ShieldCheck size={12} className="text-emerald-500" />
                  Sincronización instantánea con catálogo y accesos ERP
                </p>
              </div>

            </div>

          </div>
        </form>

      </div>

      {/* ═════════════════════════════════════════════════════════
          OVERLAY DE PROCESAMIENTO ELEGANTE (3 PASOS)
         ═════════════════════════════════════════════════════════ */}
      {isProcessing && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#18181b] rounded-3xl p-6 max-w-sm w-full border border-slate-200 dark:border-zinc-800 shadow-2xl space-y-4 animate-scale-up text-center">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 mx-auto flex items-center justify-center shadow-inner">
              <RefreshCw size={26} className="animate-spin" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {isEditing ? 'Actualizando Colaborador...' : 'Registrando Colaborador...'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {processingStep === 1 && 'Validando credenciales y reglas de seguridad...'}
                {processingStep === 2 && 'Creando cuenta y asignando privilegios RBAC...'}
                {processingStep === 3 && '¡Usuario habilitado y listo para operar!'}
              </p>
            </div>

            {/* Barra de progreso interactiva */}
            <div className="w-full bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-blue-600 h-full transition-all duration-300 rounded-full"
                style={{
                  width: processingStep === 1 ? '35%' : processingStep === 2 ? '75%' : '100%'
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para descartar cambios */}
      {DiscardModalComponent}

      {/* Sticky Mobile Bottom Action Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-3 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 shadow-lg">
        <div className="min-w-0 flex-1">
          <span className="text-[10px] uppercase font-bold text-slate-400 block leading-tight truncate">
            {form.full_name.trim() || 'Nuevo Usuario'}
          </span>
          <span className="text-xs font-bold text-slate-800 dark:text-zinc-200 truncate block">
            {form.role === 'admin' ? 'Administrador' : 'Cajero / Ventas'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => requestLeave('/usuarios')}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={
              isProcessing ||
              !form.full_name.trim() ||
              !form.email.trim() ||
              limitReached ||
              isPlatformAdminEmail(form.email) ||
              emailCheck.status === 'blocked' ||
              emailCheck.status === 'checking'
            }
            onClick={handleSubmit}
            className="px-4 py-2 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-600/30 cursor-pointer disabled:opacity-50"
          >
            <Check size={15} strokeWidth={2.5} />
            <span>{isEditing ? 'Guardar' : 'Crear'}</span>
          </button>
        </div>
      </div>

    </AppLayout>
  )
}
