import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  UserCog, Plus, Pencil, Trash2, Search, X, ShieldCheck, User,
  Mail, Lock, ToggleLeft, ToggleRight, Check, FileSpreadsheet,
  ArrowUpDown, LayoutGrid, List, AlertCircle, CheckCircle2,
  Sparkles, Crown, ArrowRight, ShieldAlert, Key, Home, TrendingUp,
  BarChart2, PieChart, Shield, RefreshCw, Copy, Award, CheckCircle, Users as UsersIcon,
  FileText, CheckSquare, XCircle, Eye
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import CustomSelect from '../components/ui/CustomSelect'
import { usersService } from '../services/usersService'
import { companySettingsService } from '../services/companySettingsService'
import { getLimits } from '../lib/planLimits'
import { useAuth } from '../context/AuthContext'
import { getDisplayUserName } from '../lib/userDisplay'

const AVATAR_PALETTES = [
  { bg: 'from-blue-600 to-indigo-700', text: 'text-white' },
  { bg: 'from-emerald-600 to-teal-700', text: 'text-white' },
  { bg: 'from-violet-600 to-purple-700', text: 'text-white' },
  { bg: 'from-amber-500 to-orange-600', text: 'text-white' },
  { bg: 'from-rose-500 to-pink-600', text: 'text-white' },
  { bg: 'from-cyan-600 to-blue-600', text: 'text-white' },
]

const RBAC_MODULES = [
  {
    module: 'Plataforma SaaS & Planes',
    description: 'Gestión global de planes Free / Pro / Enterprise, vencimientos y cobros',
    superAdmin: { access: 'Control Total', type: 'full', detail: 'Aprobar, cambiar planes y vigencias de todas las empresas' },
    admin: { access: 'Solo Solicitud', type: 'partial', detail: 'Solicitar cambio a Plan Pro y adjuntar comprobante' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'Sin visibilidad ni acceso a planes de suscripción' }
  },
  {
    module: 'Gestión de Empresas & RUC',
    description: 'Alta de empresas, identidad comercial, datos tributarios SUNAT y logotipo',
    superAdmin: { access: 'Control Global', type: 'full', detail: 'Supervisar, activar o suspender cualquier empresa' },
    admin: { access: 'Gestión Propia', type: 'full', detail: 'Configurar RUC, logo, dirección fiscal y datos de su empresa' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'Solo visualización informativa en boletas de venta' }
  },
  {
    module: 'Usuarios & Colaboradores',
    description: 'Creación de cuentas, asignación de roles, activación y desvinculación',
    superAdmin: { access: 'Auditoría Maestra', type: 'full', detail: 'Auditoría global de accesos y seguridad multiempresa' },
    admin: { access: 'Gestión de Equipo', type: 'full', detail: 'Crear colaboradores, activar/inactivar y desvincular de su empresa' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'No puede ver configuración de usuarios ni cambiar roles' }
  },
  {
    module: 'Punto de Venta (POS) & Ventas',
    description: 'Caja diaria, emisión de boletas/facturas, cobranzas y clientes',
    superAdmin: { access: 'Auditoría Global', type: 'view', detail: 'Lectura de transacciones de plataforma' },
    admin: { access: 'Control Total', type: 'full', detail: 'Emisión, anulaciones, ventas a crédito y arqueos de caja' },
    empleado: { access: 'Operativo POS', type: 'full', detail: 'Registro de ventas, consulta de catálogo y emisión rápida' }
  },
  {
    module: 'Compras & Proveedores',
    description: 'Órdenes de compra a proveedores, costos de adquisición y abastecimiento',
    superAdmin: { access: 'Auditoría Global', type: 'view', detail: 'Inspección de abastecimiento global' },
    admin: { access: 'Control Total', type: 'full', detail: 'Registrar compras, recibir stock y administrar proveedores' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'Oculto: no puede ver precios de compra ni proveedores' }
  },
  {
    module: 'Inventario & Libro Kardex',
    description: 'Control de existencias, ajustes de stock (+/-), mermas y alertas',
    superAdmin: { access: 'Auditoría Global', type: 'view', detail: 'Supervisión de almacenes y kardex' },
    admin: { access: 'Control Total', type: 'full', detail: 'Ajustes de stock (+/-), mermas, edición de costos y alertas mínimas' },
    empleado: { access: 'Solo Consulta', type: 'view', detail: 'Consulta de existencias disponibles al realizar ventas' }
  },
  {
    module: 'Finanzas, Márgenes & Reportes',
    description: 'Utilidad neta, margen comercial, reportes ejecutivos e ingresos',
    superAdmin: { access: 'Métricas SaaS', type: 'full', detail: 'Ingresos globales y analítica de empresas activas' },
    admin: { access: 'Control Total', type: 'full', detail: 'Reportes de utilidad neta, costos, balance y auditoría' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'Oculto: sin acceso a márgenes ni reportes financieros' }
  },
  {
    module: 'Configuración Fiscal & Pagos',
    description: 'Cuentas bancarias, QR Yape / Plin y formato de boleta térmica',
    superAdmin: { access: 'Administración Central', type: 'full', detail: 'Configuración de pasarelas del sistema' },
    admin: { access: 'Configuración Propia', type: 'full', detail: 'Carga de QR de cobro, números Yape/Plin y pie de boleta' },
    empleado: { access: 'Bloqueado', type: 'none', detail: 'Sin permisos de modificación de datos de cobro' }
  }
]

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}

export default function Users() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user: currentAuthUser } = useAuth()

  const [users, setUsers] = useState(() => usersService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !usersService.hasCache?.())
  const [company, setCompany] = useState(() => companySettingsService.getCached?.(currentAuthUser?.company_id) || null)

  // Filters & State
  const [search, setSearch] = useState('')
  const [segmentFilter, setSegmentFilter] = useState('ALL') // 'ALL' | 'SUPERADMIN' | 'ADMIN' | 'EMPLEADO' | 'ACTIVE' | 'INACTIVE'
  const [sortBy, setSortBy] = useState('name') // 'name' | 'role' | 'status'
  const [viewMode, setViewMode] = useState('table') // 'table' | 'grid'
  const [showMetrics, setShowMetrics] = useState(true)
  const [copiedEmail, setCopiedEmail] = useState(null)
  const [rbacModalOpen, setRbacModalOpen] = useState(false)

  // Limits Modal
  const [limitModalOpen, setLimitModalOpen] = useState(false)
  const [limitMessage, setLimitMessage] = useState('')

  // Delete modal & error banners
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [actionError, setActionError] = useState('')

  // Toast / feedback message after creating/updating from /usuarios/nuevo or /usuarios/editar/:id
  const [successToast, setSuccessToast] = useState(
    location.state?.created
      ? `¡Usuario "${location.state?.userName || ''}" registrado exitosamente!`
      : location.state?.updated
      ? `¡Usuario "${location.state?.userName || ''}" actualizado correctamente!`
      : ''
  )

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [successToast])

  async function loadAll(options = {}) {
    if (!usersService.hasCache?.() && !options?.silent) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 12000)

    try {
      const [usersList, comp] = await Promise.all([
        usersService.list(options).catch(() => []),
        companySettingsService.get().catch(() => null)
      ])
      setUsers(usersList || [])
      setCompany(comp)
    } catch (err) {
      console.error('Error cargando usuarios:', err)
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  /* ─── Global Executive Stats ─── */
  const stats = useMemo(() => {
    const totalUsers = users.length
    const superAdminCount = users.filter((u) => u.role === 'superadmin' || u.is_platform_admin).length
    const adminCount = users.filter((u) => u.role === 'admin' && !u.is_platform_admin).length
    const employeeCount = users.filter((u) => u.role !== 'admin' && u.role !== 'superadmin' && !u.is_platform_admin).length
    const activeCount = users.filter((u) => u.active !== false).length
    const inactiveCount = totalUsers - activeCount

    const limits = getLimits(company)
    const maxUsers = limits.maxUsers

    return {
      totalUsers,
      superAdminCount,
      adminCount,
      employeeCount,
      activeCount,
      inactiveCount,
      maxUsers
    }
  }, [users, company])

  /* ─── Donut Chart Calculations ─── */
  const donutData = useMemo(() => {
    const total = stats.totalUsers || 1
    const pctSuperAdmin = Math.round((stats.superAdminCount / total) * 100)
    const pctAdmin = Math.round((stats.adminCount / total) * 100)
    const pctEmployee = Math.round((stats.employeeCount / total) * 100)
    const pctInactive = Math.max(0, 100 - pctSuperAdmin - pctAdmin - pctEmployee)

    const C = 2 * Math.PI * 40 // ~251.32
    const superStroke = (pctSuperAdmin / 100) * C
    const adminStroke = (pctAdmin / 100) * C
    const empStroke = (pctEmployee / 100) * C
    const inactStroke = (pctInactive / 100) * C

    return {
      pctSuperAdmin,
      pctAdmin,
      pctEmployee,
      pctInactive,
      C,
      superStroke,
      adminStroke,
      empStroke,
      inactStroke
    }
  }, [stats])

  /* ─── Copy Email with Feedback ─── */
  const handleCopyEmail = (email, e) => {
    e?.stopPropagation()
    if (!email) return
    navigator.clipboard?.writeText(email)
    setCopiedEmail(email)
    setTimeout(() => setCopiedEmail(null), 2000)
  }

  /* ─── Check Limits and Navigate to /usuarios/nuevo ─── */
  function handleOpenCreate() {
    const limits = getLimits(company)
    if (users.length >= limits.maxUsers) {
      setLimitMessage(`Has alcanzado el límite de tu plan (${limits.maxUsers} usuario). Actualiza a Pro para registrar a todo tu equipo.`)
      setLimitModalOpen(true)
      return
    }
    navigate('/usuarios/nuevo')
  }

  /* ─── Toggle Active State ─── */
  async function toggleActive(u, e) {
    if (e) e.stopPropagation()
    setActionError('')
    try {
      const nextActive = u.active === false ? true : false
      await usersService.update(u.id, { active: nextActive })
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, active: nextActive } : item))
      )
    } catch (err) {
      console.error('Error al alternar estado del usuario:', err)
      setActionError(err?.message || 'No se pudo actualizar el estado del usuario.')
    }
  }

  /* ─── Filtered and Sorted Users ─── */
  const filtered = useMemo(() => {
    let result = users.map((u, idx) => ({
      ...u,
      avatarStyle: AVATAR_PALETTES[idx % AVATAR_PALETTES.length]
    }))

    // 1. Text Search
    const q = search.trim().toLowerCase()
    if (q) {
      result = result.filter(
        (u) =>
          (u.full_name && u.full_name.toLowerCase().includes(q)) ||
          (u.email && u.email.toLowerCase().includes(q)) ||
          (u.role && u.role.toLowerCase().includes(q))
      )
    }

    // 2. Segment Filter
    if (segmentFilter === 'SUPERADMIN') {
      result = result.filter((u) => u.role === 'superadmin' || u.is_platform_admin)
    } else if (segmentFilter === 'ADMIN') {
      result = result.filter((u) => u.role === 'admin' && !u.is_platform_admin)
    } else if (segmentFilter === 'EMPLEADO') {
      result = result.filter((u) => u.role !== 'admin' && u.role !== 'superadmin' && !u.is_platform_admin)
    } else if (segmentFilter === 'ACTIVE') {
      result = result.filter((u) => u.active !== false)
    } else if (segmentFilter === 'INACTIVE') {
      result = result.filter((u) => u.active === false)
    }

    // 3. Sorting
    if (sortBy === 'name') {
      result.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
    } else if (sortBy === 'role') {
      result.sort((a, b) => (a.role || '').localeCompare(b.role || ''))
    } else if (sortBy === 'status') {
      result.sort((a, b) => (b.active !== false ? 1 : 0) - (a.active !== false ? 1 : 0))
    }

    return result
  }, [users, search, segmentFilter, sortBy])

  /* ─── Export to Excel / CSV ─── */
  const handleExportExcel = () => {
    const headers = ['Nombre Completo', 'Correo Electrónico', 'Rol / Permisos', 'Estado de la Cuenta']

    const rows = filtered.map((u) => [
      `"${(u.full_name || '').replace(/"/g, '""')}"`,
      `"${u.email || ''}"`,
      u.role === 'superadmin' || u.is_platform_admin ? 'Super Admin' : u.role === 'admin' ? 'Administrador' : 'Empleado',
      u.active !== false ? 'Activo' : 'Inactivo'
    ])

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `directorio-usuarios-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  /* ─── Delete User ─── */
  async function handleDelete() {
    if (!confirmDelete) return
    setDeleting(true)
    setDeleteError('')
    setActionError('')
    const removedName = getDisplayUserName(confirmDelete)
    try {
      await usersService.remove(confirmDelete.id)
      setConfirmDelete(null)
      setSuccessToast(`Usuario "${removedName}" desvinculado y eliminado de tu empresa.`)
      await loadAll({ forceRefresh: true })
    } catch (err) {
      console.error(err)
      setDeleteError(err?.message || 'No se pudo quitar al usuario de tu empresa.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppLayout title="Usuarios y Roles">
      <div className="space-y-6 max-w-[1440px] mx-auto pb-16 animate-fade-in">

        {/* ═════════════════════════════════════════════════════════
            SUCCESS TOAST NOTIFICATION
           ═════════════════════════════════════════════════════════ */}
        {successToast && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs animate-slide-up">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successToast}</span>
            </div>
            <button
              onClick={() => setSuccessToast('')}
              className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 p-1 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {actionError && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs animate-slide-up">
            <div className="flex items-center gap-2.5">
              <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button
              onClick={() => setActionError('')}
              className="text-rose-600 dark:text-rose-400 hover:text-rose-800 p-1 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            0. TOP EXECUTIVE HEADER TOOLBAR & BREADCRUMB
           ═════════════════════════════════════════════════════════ */}
        <div className="space-y-3">
          {/* Breadcrumb */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
            <Home size={12} className="text-slate-400" />
            <span>/</span>
            <span>MÓDULO DE ADMINISTRACIÓN</span>
            <span>/</span>
            <span>CONTROL DE ACCESO</span>
            <span>/</span>
            <span className="text-[#1B4FD8] dark:text-blue-400">EQUIPO & USUARIOS</span>
          </div>

          {/* Title & Actions Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-[26px] font-black text-slate-900 dark:text-white tracking-tight">
                  Equipo y Permisos
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/40">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1B4FD8] animate-pulse" />
                  {users.length} CUENTAS
                </span>
              </div>
              <p className="hidden sm:block text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                Controla los colaboradores de tu empresa, asigna roles de administración o ventas y audita cuentas activas.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap w-full sm:w-auto justify-between sm:justify-end">
              {/* Toggle KPI Metrics */}
              <button
                onClick={() => setShowMetrics((prev) => !prev)}
                className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                title="Mostrar u ocultar métricas clave"
              >
                <TrendingUp size={15} className="text-slate-400 dark:text-zinc-400" />
                <span>{showMetrics ? 'KPIs' : 'Ver KPIs'}</span>
              </button>

              {/* Refresh Button */}
              <button
                onClick={loadAll}
                className="p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shadow-xs"
                title="Actualizar colaboradores"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>

              {/* Export Excel */}
              <button
                onClick={handleExportExcel}
                className="hidden sm:flex px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold items-center gap-2 transition-colors cursor-pointer shadow-xs"
                title="Descargar directorio de usuarios en Excel / CSV"
              >
                <FileSpreadsheet size={16} className="text-emerald-600 dark:text-emerald-400" />
                <span>Exportar Excel</span>
              </button>

              {/* Primary New User Button */}
              <button
                onClick={handleOpenCreate}
                className="flex-1 sm:flex-none px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] active:scale-95 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/25 transition-all cursor-pointer"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>+ Nuevo Usuario</span>
              </button>
            </div>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            1. 4 EXECUTIVE KPIS (2x2 en móvil)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 animate-fade-in">

            {/* Card 1: Colaboradores Registrados */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <UsersIcon size={13} className="text-[#1B4FD8] shrink-0" />
                    <span className="truncate">COLABORADORES</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40 shrink-0 whitespace-nowrap">
                    RBAC
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : `${stats.totalUsers}`}
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-[#1B4FD8] dark:text-blue-400 font-semibold truncate">
                    {stats.maxUsers === Infinity ? 'Plan Pro Ilimitado' : `Límite: ${stats.maxUsers}`}
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Capacidad equipo</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 w-full" />
                </div>
              </div>
            </div>

            {/* Card 2: Administradores */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <ShieldCheck size={13} className="text-purple-600 shrink-0" />
                    <span className="truncate">ADMINS</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200/60 dark:border-purple-900/40 shrink-0 whitespace-nowrap">
                    <span className="hidden sm:inline">ACCESO SUPREMO</span>
                    <span className="sm:hidden">ADMIN</span>
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-purple-600 dark:text-purple-400 tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : `${stats.adminCount}`}
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-purple-600 dark:text-purple-400 font-semibold truncate">
                    Control total
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Dueño / Gerencia</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 w-full" />
                </div>
              </div>
            </div>

            {/* Card 3: Vendedores / Empleados */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <User size={13} className="text-emerald-600 shrink-0" />
                    <span className="truncate">VENDEDORES</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-900/40 shrink-0 whitespace-nowrap">
                    POS
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : `${stats.employeeCount}`}
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                    Punto de venta
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Operación diaria</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 w-full" />
                </div>
              </div>
            </div>

            {/* Card 4: Cuentas Habilitadas */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <Key size={13} className="text-amber-500 shrink-0" />
                    <span className="truncate">HABILITADAS</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/60 dark:border-amber-900/40 shrink-0 whitespace-nowrap">
                    ACTIVO
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : `${stats.activeCount}`}
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    {stats.inactiveCount > 0 ? `${stats.inactiveCount} inactivos` : '100% habilitadas'}
                  </span>
                  <span className="font-mono text-slate-400">Operativo</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 w-full" />
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. EXECUTIVE MIDDLE ANALYTICS (ROLES & MATRIZ RBAC)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-in">

            {/* DONUT: DISTRIBUCIÓN DE ROLES Y ACCESOS (5 COLS) */}
            <div className="lg:col-span-5 bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <PieChart size={16} className="text-[#1B4FD8] dark:text-blue-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Distribución de Roles y Accesos
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {stats.totalUsers} usuarios
                </span>
              </div>

              <div className="flex items-center justify-center py-4">
                <div className="relative w-36 h-36">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="12"
                      className="text-slate-100 dark:text-zinc-800"
                    />
                    {donutData.pctSuperAdmin > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="transparent"
                        stroke="#F59E0B"
                        strokeWidth="12"
                        strokeDasharray={`${donutData.superStroke} ${donutData.C}`}
                        strokeDashoffset="0"
                        strokeLinecap="round"
                      />
                    )}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#8B5CF6"
                      strokeWidth="12"
                      strokeDasharray={`${donutData.adminStroke} ${donutData.C}`}
                      strokeDashoffset={-donutData.superStroke}
                      strokeLinecap="round"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#10B981"
                      strokeWidth="12"
                      strokeDasharray={`${donutData.empStroke} ${donutData.C}`}
                      strokeDashoffset={-(donutData.superStroke + donutData.adminStroke)}
                      strokeLinecap="round"
                    />
                    {donutData.pctInactive > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="transparent"
                        stroke="#F43F5E"
                        strokeWidth="12"
                        strokeDasharray={`${donutData.inactStroke} ${donutData.C}`}
                        strokeDashoffset={-(donutData.superStroke + donutData.adminStroke + donutData.empStroke)}
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="text-2xl font-black font-mono text-slate-900 dark:text-white leading-none">
                      {stats.totalUsers}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider mt-1">
                      CUENTAS
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800 text-center">
                <div className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
                    SUPER ADMIN
                  </span>
                  <span className="text-xs font-black font-mono text-slate-800 dark:text-zinc-100 mt-0.5 block">
                    {stats.superAdminCount} ({donutData.pctSuperAdmin}%)
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/30">
                  <span className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider block">
                    ADMINS
                  </span>
                  <span className="text-xs font-black font-mono text-slate-800 dark:text-zinc-100 mt-0.5 block">
                    {stats.adminCount} ({donutData.pctAdmin}%)
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">
                    EMPLEADOS
                  </span>
                  <span className="text-xs font-black font-mono text-slate-800 dark:text-zinc-100 mt-0.5 block">
                    {stats.employeeCount} ({donutData.pctEmployee}%)
                  </span>
                </div>
              </div>
            </div>

            {/* MATRIZ DE SEGURIDAD & PRIVILEGIOS RBAC (7 COLS) */}
            <div className="lg:col-span-7 bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-xs flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <Shield size={16} className="text-[#1B4FD8] dark:text-blue-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Matriz de Seguridad & Privilegios RBAC
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRbacModalOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-3 py-1 rounded-xl border border-blue-200 dark:border-blue-800/60 transition cursor-pointer"
                  >
                    <Eye size={13} />
                    <span>Ver Matriz Completa</span>
                  </button>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle size={12} /> Políticas Activas
                  </span>
                </div>
              </div>

              {/* 3 ROLES CARDS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-3">
                {/* Super Admin */}
                <div className="p-3.5 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 flex flex-col justify-between">
                  <div>
                    <div className="mb-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700">
                        <Crown size={12} className="text-amber-600 dark:text-amber-400" /> Super Admin
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
                      PLATAFORMA SAAS
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug mt-1.5">
                      Control supremo: activación y cobro de planes Pro, supervisión multi-empresa, auditoría global y soporte técnico maestro.
                    </p>
                  </div>
                  <div className="pt-2.5 mt-3 border-t border-amber-200/60 dark:border-amber-900/40 text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300">
                    Acceso irrestricto
                  </div>
                </div>

                {/* Administrador */}
                <div className="p-3.5 rounded-xl bg-purple-50/40 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-800/60 flex flex-col justify-between">
                  <div>
                    <div className="mb-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-black bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-700">
                        <ShieldCheck size={12} className="text-purple-600 dark:text-purple-400" /> Administrador
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider block">
                      DUEÑO DE EMPRESA
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug mt-1.5">
                      Control absoluto de su empresa: ventas, compras, libro kardex, edición de catálogo, reportes de margen, configuración y colaboradores.
                    </p>
                  </div>
                  <div className="pt-2.5 mt-3 border-t border-purple-200/60 dark:border-purple-900/40 text-[10.5px] font-extrabold text-purple-700 dark:text-purple-300">
                    Acceso total a su empresa
                  </div>
                </div>

                {/* Empleado */}
                <div className="p-3.5 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col justify-between">
                  <div>
                    <div className="mb-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700">
                        <User size={12} className="text-emerald-600 dark:text-emerald-400" /> Empleado
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">
                      PUNTO DE VENTA
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-300 leading-snug mt-1.5">
                      Operación diaria de caja: emisión de comprobantes (boleta/factura), registro de clientes y consulta de existencias disponibles.
                    </p>
                  </div>
                  <div className="pt-2.5 mt-3 border-t border-emerald-200/60 dark:border-emerald-900/40 text-[10.5px] font-extrabold text-emerald-700 dark:text-emerald-300">
                    Punto de Venta / Caja
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <Key size={14} className="text-amber-500" />
                  Cifrado de credenciales de alta seguridad
                </span>
                <Link to="/planes" className="text-blue-600 dark:text-blue-400 font-bold hover:underline flex items-center gap-1">
                  Gestionar Plan <ArrowRight size={13} />
                </Link>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            3. CONTROL BAR (SEARCH, SEGMENT PILLS, SORT, VIEW SWITCH)
           ═════════════════════════════════════════════════════════ */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">

            {/* Search Input */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-9 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-900 focus:border-[#1B4FD8] focus:ring-2 focus:ring-blue-500/10 transition-all outline-none font-medium"
                placeholder="Buscar colaborador por nombre, correo o rol…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Segment Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 no-scrollbar shrink-0">
              <button
                type="button"
                onClick={() => setSegmentFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  segmentFilter === 'ALL'
                    ? 'bg-[#1B4FD8] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                Todos ({users.length})
              </button>
              {stats.superAdminCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSegmentFilter('SUPERADMIN')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                    segmentFilter === 'SUPERADMIN'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                  }`}
                >
                  Super Admin ({stats.superAdminCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSegmentFilter('ADMIN')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  segmentFilter === 'ADMIN'
                    ? 'bg-[#1B4FD8] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                Administradores ({stats.adminCount})
              </button>
              <button
                type="button"
                onClick={() => setSegmentFilter('EMPLEADO')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  segmentFilter === 'EMPLEADO'
                    ? 'bg-[#1B4FD8] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                Empleados ({stats.employeeCount})
              </button>
              <button
                type="button"
                onClick={() => setSegmentFilter('ACTIVE')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  segmentFilter === 'ACTIVE'
                    ? 'bg-[#1B4FD8] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                Activos ({stats.activeCount})
              </button>
            </div>

            {/* Sort & View Mode */}
            <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
              <div className="w-[165px] shrink-0">
                <CustomSelect
                  compact
                  icon={ArrowUpDown}
                  searchable={false}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  options={[
                    { value: 'name', label: 'Nombre A-Z' },
                    { value: 'role', label: 'Rol' },
                    { value: 'status', label: 'Estado de Cuenta' }
                  ]}
                />
              </div>

              {/* View Switch */}
              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl border border-slate-200/80 dark:border-zinc-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Vista en tabla"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-zinc-700 text-[#1B4FD8] dark:text-white shadow-xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <List size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista en tarjetas"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-zinc-700 text-[#1B4FD8] dark:text-white shadow-xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid size={16} />
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            4. MAIN CONTENT: TABLE OR GRID
           ═════════════════════════════════════════════════════════ */}
        {loading ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-16 flex flex-col items-center justify-center text-center shadow-xs">
            <div className="w-10 h-10 rounded-full border-2 border-blue-600 border-t-transparent animate-spin mb-3" />
            <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
              Cargando colaboradores y accesos…
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-8 shadow-xs">
            <EmptyState
              icon={UserCog}
              title="Sin usuarios encontrados"
              description={
                search || segmentFilter !== 'ALL'
                  ? 'No hay colaboradores que coincidan con la búsqueda o filtro aplicado.'
                  : 'Registra a los colaboradores de tu empresa para otorgarles acceso al sistema.'
              }
              action={
                search || segmentFilter !== 'ALL' ? (
                  <button
                    onClick={() => {
                      setSearch('')
                      setSegmentFilter('ALL')
                    }}
                    className="btn-secondary text-xs"
                  >
                    Restablecer filtros
                  </button>
                ) : (
                  <button onClick={handleOpenCreate} className="btn-primary text-xs">
                    <Plus size={15} /> Nuevo Usuario
                  </button>
                )
              }
            />
          </div>
        ) : viewMode === 'table' ? (
          /* ─── 4A. TABLE VIEW / RESPONSIVE VIEW ─── */
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden shadow-xs">
            {/* Mobile Users Card List (md:hidden) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-zinc-800 p-3 space-y-3">
              {filtered.map((u) => {
                const isSelf = currentAuthUser?.email === u.email

                return (
                  <div key={u.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${u.avatarStyle.bg} flex items-center justify-center font-black text-xs text-white shrink-0 shadow-xs`}>
                          {getInitials(u.full_name || u.email)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white text-xs truncate">
                            {getDisplayUserName(u)} {isSelf && <span className="text-[10px] text-blue-600 font-bold">(Tú)</span>}
                          </p>
                          <span className="text-[10px] text-slate-400 font-mono truncate block">
                            {u.email}
                          </span>
                        </div>
                      </div>

                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${
                        u.role === 'superadmin' || u.is_platform_admin
                          ? 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200'
                          : u.role === 'admin'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300'
                      }`}>
                        {u.role === 'superadmin' || u.is_platform_admin ? 'Super Admin' : u.role === 'admin' ? 'Admin' : 'Empleado'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 pt-1 border-t border-slate-50 dark:border-zinc-850">
                      <button
                        type="button"
                        onClick={(e) => toggleActive(u, e)}
                        className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                          u.active !== false ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      >
                        {u.active !== false ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                        <span>{u.active !== false ? 'Activo' : 'Inactivo'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/usuarios/editar/${u.id}`)}
                          className="p-1 text-slate-500 hover:text-blue-600 cursor-pointer"
                          title="Editar"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setDeleteError(''); setConfirmDelete(u) }}
                          disabled={isSelf}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-30"
                          title="Eliminar"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/50 text-[11px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Colaborador / Usuario</th>
                    <th className="py-3.5 px-4">Correo Electrónico</th>
                    <th className="py-3.5 px-4">Rol / Permisos</th>
                    <th className="py-3.5 px-4 text-center">Estado de Cuenta</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                  {filtered.map((u) => {
                    const isSelf = currentAuthUser?.email === u.email

                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors group cursor-pointer"
                        onClick={() => navigate(`/usuarios/editar/${u.id}`)}
                      >
                        {/* Name + Avatar */}
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${u.avatarStyle.bg} flex items-center justify-center font-black text-xs text-white shrink-0 shadow-xs group-hover:scale-105 transition-transform`}
                            >
                              {getInitials(u.full_name || u.email)}
                            </div>
                            <div>
                              <p className="font-extrabold text-slate-900 dark:text-white text-sm group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors flex items-center gap-1.5 leading-snug">
                                <span>{getDisplayUserName(u)}</span>
                                {isSelf && (
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 rounded-md">
                                    Tú
                                  </span>
                                )}
                                {u.is_platform_admin && (
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 rounded-md">
                                    Super Admin
                                  </span>
                                )}
                              </p>
                              <span className="text-[11px] text-slate-400 dark:text-zinc-500 font-mono sm:hidden">
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Email with copy button */}
                        <td className="py-4 px-4 text-slate-600 dark:text-zinc-400 font-mono text-[11.5px]" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5 group/email">
                            <span>{u.email}</span>
                            <button
                              type="button"
                              onClick={(e) => handleCopyEmail(u.email, e)}
                              className="p-1 text-slate-300 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                              title="Copiar correo"
                            >
                              {copiedEmail === u.email ? (
                                <Check size={12} className="text-emerald-500" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                        </td>

                        {/* Role */}
                        <td className="py-4 px-4">
                          {u.role === 'superadmin' || u.is_platform_admin ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700 shadow-xs">
                              <Crown size={13} className="text-amber-600 dark:text-amber-400" /> Super Admin
                            </span>
                          ) : u.role === 'admin' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 shadow-xs">
                              <ShieldCheck size={13} /> Administrador
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800 shadow-xs">
                              <User size={13} /> Empleado
                            </span>
                          )}
                        </td>

                        {/* Active status with toggle */}
                        <td className="py-4 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => toggleActive(u, e)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              u.active !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100 shadow-xs'
                                : 'bg-slate-100 text-slate-500 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700 hover:bg-slate-200'
                            }`}
                            title={u.active !== false ? 'Desactivar acceso al sistema' : 'Habilitar acceso'}
                          >
                            {u.active !== false ? (
                              <>
                                <ToggleRight size={18} className="text-emerald-600 dark:text-emerald-400" />
                                <span>Activo</span>
                              </>
                            ) : (
                              <>
                                <ToggleLeft size={18} className="text-slate-400" />
                                <span>Inactivo</span>
                              </>
                            )}
                          </button>
                        </td>

                        {/* Actions */}
                        <td className="py-4 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => navigate(`/usuarios/editar/${u.id}`)}
                              title="Editar usuario"
                              className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-zinc-800 dark:hover:text-blue-400 transition-colors cursor-pointer"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              onClick={() => { setDeleteError(''); setConfirmDelete(u) }}
                              disabled={isSelf}
                              title={isSelf ? 'No puedes eliminar tu propia cuenta' : 'Quitar usuario de esta empresa'}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-zinc-800 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="p-3.5 bg-slate-50/70 dark:bg-zinc-800/40 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
              <span>
                Mostrando <strong className="text-slate-800 dark:text-white">{filtered.length}</strong> de <strong className="text-slate-800 dark:text-white">{users.length}</strong> colaboradores registrados
              </span>
              <span>Control de Acceso y Credenciales ERP</span>
            </div>
          </div>
        ) : (
          /* ─── 4B. GRID CARDS VIEW ─── */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((u) => {
              const isSelf = currentAuthUser?.email === u.email

              return (
                <div
                  key={u.id}
                  className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-xs hover:shadow-card hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between group"
                >
                  <div>
                    {/* Header: Avatar + User Name + Actions */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${u.avatarStyle.bg} flex items-center justify-center font-black text-sm text-white shrink-0 group-hover:scale-105 transition-transform shadow-xs`}
                        >
                          {getInitials(u.full_name || u.email)}
                        </div>
                        <div className="min-w-0">
                          <h3
                            onClick={() => navigate(`/usuarios/editar/${u.id}`)}
                            className="font-extrabold text-slate-900 dark:text-white text-base leading-snug truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors cursor-pointer"
                          >
                            {getDisplayUserName(u)}
                          </h3>
                          <p className="text-xs text-slate-400 dark:text-zinc-500 truncate mt-0.5 font-mono">
                            {u.email}
                          </p>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => navigate(`/usuarios/editar/${u.id}`)}
                          title="Editar usuario"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => { setDeleteError(''); setConfirmDelete(u) }}
                          disabled={isSelf}
                          title={isSelf ? 'No puedes eliminar tu propia cuenta' : 'Quitar usuario de esta empresa'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer: Role and Status */}
                  <div className="pt-3.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                    <div>
                      {u.role === 'superadmin' || u.is_platform_admin ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700">
                          <Crown size={13} className="text-amber-600 dark:text-amber-400" /> Super Admin
                        </span>
                      ) : u.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800">
                          <ShieldCheck size={13} /> Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800">
                          <User size={13} /> Empleado
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => toggleActive(u, e)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        u.active !== false
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-500 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700 hover:bg-slate-200'
                      }`}
                    >
                      {u.active !== false ? (
                        <>
                          <ToggleRight size={17} className="text-emerald-600 dark:text-emerald-400" />
                          <span>Activo</span>
                        </>
                      ) : (
                        <>
                          <ToggleLeft size={17} className="text-slate-400" />
                          <span>Inactivo</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

      </div>

      {/* ═════════════════════════════════════════════════════════
          5. PLAN LIMIT MODAL (IF REACHED ON FREE TIER)
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={limitModalOpen}
        onClose={() => setLimitModalOpen(false)}
        title="Límite del Plan Alcanzado"
        width="max-w-md"
      >
        <div className="space-y-4 p-2 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto shadow-xs">
            <Crown size={24} />
          </div>
          <div className="space-y-1">
            <h4 className="font-display font-bold text-slate-900 dark:text-zinc-100 text-base">
              Límite de usuarios alcanzado
            </h4>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              {limitMessage || 'Alcanzaste el límite de tu plan actual. Actualiza a Pro para agregar más usuarios y colaboradores.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setLimitModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800 transition cursor-pointer"
            >
              Cerrar
            </button>
            <Link
              to="/planes"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Sparkles size={13} className="text-amber-300" />
              <span>Ver Planes Pro</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </Modal>

      {/* ═════════════════════════════════════════════════════════
          6. CONFIRM DELETE MODAL
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={!!confirmDelete}
        onClose={() => { setDeleteError(''); setConfirmDelete(null) }}
        title="Quitar / Eliminar Usuario"
        width="max-w-md"
      >
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-zinc-300 break-words">
              ¿Estás seguro de que deseas quitar de tu empresa a{' '}
              <strong className="text-slate-900 dark:text-zinc-100">{getDisplayUserName(confirmDelete)}</strong>{' '}
              <span className="text-xs font-mono text-slate-400 break-all">({confirmDelete.email})</span>?
            </p>

            <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl p-3">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">
                Esta acción desvinculará de inmediato a este usuario y revocará su acceso a tu empresa.
              </span>
            </div>

            {deleteError && (
              <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl p-3">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span className="min-w-0 flex-1 font-semibold leading-relaxed break-words">{deleteError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => { setDeleteError(''); setConfirmDelete(null) }}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="btn-danger"
              >
                {deleting ? 'Quitando…' : 'Quitar Usuario'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ═════════════════════════════════════════════════════════
          7. FULL RBAC MATRIX BREAKDOWN MODAL (3 ROLES)
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={rbacModalOpen}
        onClose={() => setRbacModalOpen(false)}
        title="Matriz Completa de Seguridad & Privilegios RBAC"
        width="max-w-4xl"
      >
        <div className="space-y-4">
          {/* Header Explanatory Banner */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Shield size={20} />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                  Jerarquía de Roles de Seguridad (3 Niveles)
                </h4>
                <p className="text-[11.5px] text-slate-500 dark:text-zinc-400 mt-0.5">
                  Separación estricta de responsabilidades protegida con Row-Level Security (RLS) en base de datos.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700">
                Super Admin
              </span>
              <span className="text-slate-300 dark:text-zinc-600">&gt;</span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 border border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700">
                Administrador
              </span>
              <span className="text-slate-300 dark:text-zinc-600">&gt;</span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700">
                Empleado
              </span>
            </div>
          </div>

          {/* Matrix Table */}
          <div className="border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden max-h-[60vh] overflow-y-auto no-scrollbar shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-zinc-800/95 backdrop-blur-sm border-b border-slate-200 dark:border-zinc-700">
                <tr className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                  <th className="py-3 px-3.5 sm:w-1/4">Módulo ERP</th>
                  <th className="py-3 px-3.5 sm:w-1/4 text-amber-700 dark:text-amber-400">
                    <span className="inline-flex items-center gap-1">
                      <Crown size={12} /> Super Admin
                    </span>
                  </th>
                  <th className="py-3 px-3.5 sm:w-1/4 text-purple-700 dark:text-purple-400">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck size={12} /> Administrador
                    </span>
                  </th>
                  <th className="py-3 px-3.5 sm:w-1/4 text-emerald-700 dark:text-emerald-400">
                    <span className="inline-flex items-center gap-1">
                      <User size={12} /> Empleado / Ventas
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 bg-white dark:bg-[#141417]">
                {RBAC_MODULES.map((item, idx) => {
                  const renderBadge = (roleData) => {
                    const isFull = roleData.type === 'full'
                    const isPartial = roleData.type === 'partial'
                    const isView = roleData.type === 'view'
                    const isNone = roleData.type === 'none'

                    let badgeClasses = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300'
                    let IconComponent = CheckCircle2

                    if (isFull) {
                      badgeClasses = 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      IconComponent = CheckCircle2
                    } else if (isPartial || isView) {
                      badgeClasses = 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                      IconComponent = Eye
                    } else if (isNone) {
                      badgeClasses = 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                      IconComponent = XCircle
                    }

                    return (
                      <div className="space-y-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-extrabold border ${badgeClasses}`}>
                          <IconComponent size={11} />
                          <span>{roleData.access}</span>
                        </span>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug">
                          {roleData.detail}
                        </p>
                      </div>
                    )
                  }

                  return (
                    <tr
                      key={item.module}
                      className={idx % 2 === 0 ? 'bg-transparent' : 'bg-slate-50/40 dark:bg-zinc-900/30'}
                    >
                      <td className="py-3 px-3.5 align-top font-bold text-slate-900 dark:text-white">
                        <div className="font-extrabold">{item.module}</div>
                        <div className="text-[10.5px] font-normal text-slate-400 dark:text-zinc-500 mt-0.5 leading-tight">
                          {item.description}
                        </div>
                      </td>
                      <td className="py-3 px-3.5 align-top">
                        {renderBadge(item.superAdmin)}
                      </td>
                      <td className="py-3 px-3.5 align-top">
                        {renderBadge(item.admin)}
                      </td>
                      <td className="py-3 px-3.5 align-top">
                        {renderBadge(item.empleado)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Footer Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800 text-xs">
            <span className="text-slate-400 dark:text-zinc-500 text-[11px]">
              Los roles solo pueden ser modificados por un Administrador de la empresa o Superadmin.
            </span>
            <button
              type="button"
              onClick={() => setRbacModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-100 hover:bg-slate-800 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 text-xs font-bold transition cursor-pointer shrink-0"
            >
              Entendido / Cerrar
            </button>
          </div>
        </div>
      </Modal>

    </AppLayout>
  )
}
