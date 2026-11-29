import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  Plus, Pencil, ArrowDownLeft, ArrowUpRight, ArrowLeftRight,
  Trash2, Search, X, Filter, ArrowUpDown, Package,
  Clock, AlertTriangle, FileText, CheckCircle2,
  TrendingUp, TrendingDown, HelpCircle, FileSpreadsheet,
  Calendar, ChevronLeft, ChevronRight, Copy, Check,
  ShoppingCart, ShoppingBag, SlidersHorizontal, RefreshCw,
  Boxes, ShieldAlert, ArrowDownCircle, ArrowUpCircle, User, Bot,
  Home, BarChart2, PieChart, Sparkles, Truck, LayoutGrid, List, Lock
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import CustomSelect from '../components/ui/CustomSelect'
import { inventoryMovementsService } from '../services/inventoryMovementsService'
import { productsService } from '../services/productsService'
import { salesService } from '../services/salesService'
import { purchasesService } from '../services/purchasesService'
import { usersService } from '../services/usersService'
import { useAuth } from '../context/AuthContext'
import { getDisplayUserName, getInitials, getRoleLabel, resolveCompanyOwner } from '../lib/userDisplay'

const fmtN = (n) => (Number(n) || 0).toLocaleString('es-PE')

const emptyForm = {
  product_id: '',
  type: 'entrada',
  quantity: '',
  reason: '',
  reference: ''
}

const QUICK_REASONS = {
  entrada: [
    'Ingreso de mercadería',
    'Devolución de cliente',
    'Ajuste de inventario (+)',
    'Reconteo físico',
    'Producción terminada'
  ],
  salida: [
    'Ajuste por merma / daño',
    'Uso interno / muestra',
    'Ajuste de inventario (-)',
    'Devolución a proveedor',
    'Pérdida o caducidad'
  ]
}

/* ── Formateador de Fecha y Hora limpia ── */
function formatDateTime(dateStr) {
  if (!dateStr) return { date: '—', time: '' }
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return { date: String(dateStr), time: '' }
  const date = d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
  const time = d.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
  return { date, time }
}

export default function InventoryMovements() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user: currentAuthUser } = useAuth()
  const [notification, setNotification] = useState(null)

  useEffect(() => {
    if (location.state?.successNotification) {
      setNotification(location.state.successNotification)
      window.history.replaceState({}, document.title)
      const timer = setTimeout(() => setNotification(null), 5500)
      return () => clearTimeout(timer)
    }
  }, [location.state])

  const [movements, setMovements] = useState(() => inventoryMovementsService.getCached?.() || [])
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [sales, setSales] = useState(() => salesService.getCached?.() || [])
  const [purchases, setPurchases] = useState(() => purchasesService.getCached?.() || [])
  const [collaborators, setCollaborators] = useState(() => usersService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !inventoryMovementsService.hasCache?.())

  // View state & KPIs
  const [showMetrics, setShowMetrics] = useState(true)
  const [chartPeriod, setChartPeriod] = useState('6MONTHS')
  const [viewMode, setViewMode] = useState('table') // 'table' | 'grid'

  // Filters & Sorting
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL') // 'ALL' | 'entrada' | 'salida'
  const [responsibleFilter, setResponsibleFilter] = useState('ALL') // 'ALL' or user email / name
  const [sortBy, setSortBy] = useState('recent') // 'recent' | 'oldest' | 'highest' | 'lowest'

  // Date Range Filtering (Kardex Audit)
  const [datePreset, setDatePreset] = useState('ALL') // 'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM'
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Reference copy feedback
  const [copiedRef, setCopiedRef] = useState(null)

  // Modals & Form
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)

  async function loadAll(options = {}) {
    if (!inventoryMovementsService.hasCache?.() && !options?.silent) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 12000)

    try {
      const [m, p, s, pur, u] = await Promise.all([
        inventoryMovementsService.list(options).catch(() => []),
        productsService.list(options).catch(() => []),
        salesService.list(options).catch(() => []),
        purchasesService.list(options).catch(() => []),
        usersService.list().catch(() => [])
      ])
      setMovements(m || [])
      setProducts(p || [])
      setSales(s || [])
      setPurchases(pur || [])
      setCollaborators(u || [])
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()

    const handleCacheInvalidated = (e) => {
      const tbl = e?.detail?.table
      if (!tbl || tbl === 'inventory_movements' || tbl === 'products' || tbl === 'sales' || tbl === 'purchases') {
        loadAll({ forceRefresh: true, silent: true })
      }
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadAll({ forceRefresh: true, silent: true })
      }
    }
    window.addEventListener('cya_cache_invalidated', handleCacheInvalidated)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('cya_cache_invalidated', handleCacheInvalidated)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const ownerAdmin = useMemo(
    () => resolveCompanyOwner(collaborators, currentAuthUser),
    [collaborators, currentAuthUser]
  )

  /* ─── Helper: Resolver el colaborador responsable de cada movimiento ─── */
  const getMovementResponsible = (m) => {
    if (!m) return ownerAdmin

    const refLow = (m.reference || '').toLowerCase()
    const rsnLow = (m.reason || '').toLowerCase()
    if (refLow.includes('asistente') || rsnLow.includes('asistente') || refLow.includes('ia')) {
      return {
        name: 'Asistente IA',
        role: 'bot',
        initials: 'IA',
        email: 'asistente@erp.com',
        isAi: true
      }
    }

    const resolveFromUserObj = (userObj) => {
      const name = getDisplayUserName(userObj)
      return {
        name,
        role: userObj.role || 'empleado',
        initials: getInitials(name),
        email: userObj.email || ''
      }
    }

    if (m.user_id) {
      const matched = collaborators.find((c) => String(c.id) === String(m.user_id))
      if (matched) return resolveFromUserObj(matched)
      if (currentAuthUser && String(currentAuthUser.id) === String(m.user_id)) {
        return resolveFromUserObj(currentAuthUser)
      }
    }

    if (m.reference) {
      const refClean = m.reference.replace('#', '').trim().toLowerCase()
      const sale = sales.find((s) => s.id && String(s.id).toLowerCase().includes(refClean))
      if (sale) {
        const matched = collaborators.find(
          (u) => (sale.user_id && String(u.id) === String(sale.user_id)) ||
                 (u.email && (sale.seller_name?.toLowerCase() === u.email.toLowerCase() || sale.notes?.toLowerCase().includes(u.email.toLowerCase()))) ||
                 (u.full_name && sale.seller_name?.toLowerCase() === u.full_name.toLowerCase())
        )
        if (matched) return resolveFromUserObj(matched)
        if (sale.user_id && currentAuthUser && String(currentAuthUser.id) === String(sale.user_id)) {
          return resolveFromUserObj(currentAuthUser)
        }
        if (sale.seller_name) {
          const isOwnerEmail = ownerAdmin.email && sale.seller_name.toLowerCase() === ownerAdmin.email.toLowerCase()
          if (isOwnerEmail || sale.seller_name.toLowerCase() === 'admin' || sale.seller_name.toLowerCase() === 'administrador') {
            return ownerAdmin
          }
          const name = getDisplayUserName({ full_name: sale.seller_name, email: sale.seller_name.includes('@') ? sale.seller_name : '' })
          return {
            name,
            role: 'empleado',
            initials: getInitials(name),
            email: sale.seller_name.includes('@') ? sale.seller_name : ''
          }
        }
      }

      const purchase = purchases.find((p) => p.id && String(p.id).toLowerCase().includes(refClean))
      if (purchase?.user_id) {
        const matched = collaborators.find((c) => String(c.id) === String(purchase.user_id))
        if (matched) return resolveFromUserObj(matched)
        if (currentAuthUser && String(currentAuthUser.id) === String(purchase.user_id)) {
          return resolveFromUserObj(currentAuthUser)
        }
      }
    }

    return ownerAdmin
  }

  /* ─── Metrics Computations ─── */
  const stats = useMemo(() => {
    const totalCount = movements.length
    const entries = movements.filter((m) => m.type === 'entrada')
    const exits = movements.filter((m) => m.type === 'salida')

    const totalInUnits = entries.reduce((sum, m) => sum + (Number(m.quantity) || 0), 0)
    const totalOutUnits = exits.reduce((sum, m) => sum + (Number(m.quantity) || 0), 0)
    const netBalance = totalInUnits - totalOutUnits

    return {
      totalCount,
      entriesCount: entries.length,
      exitsCount: exits.length,
      totalInUnits,
      totalOutUnits,
      netBalance
    }
  }, [movements])

  /* ─── Monthly Kardex Activity Chart (Area Chart) ─── */
  const monthlyChartData = useMemo(() => {
    const months = ['Ago', 'Set', 'Oct', 'Nov', 'Dic', 'Ene']
    const totals = [0, 0, 0, 0, 0, 0]

    movements.forEach((m) => {
      if (m.created_at) {
        const d = new Date(m.created_at)
        const mIdx = d.getMonth()
        const mappedIdx = (mIdx + 6) % 6
        if (mappedIdx >= 0 && mappedIdx < totals.length) {
          totals[mappedIdx] += Number(m.quantity) || 1
        }
      }
    })

    return months.map((m, i) => ({ month: m, amount: totals[i] }))
  }, [movements])

  const maxChartVal = useMemo(() => {
    const max = Math.max(...monthlyChartData.map((d) => d.amount), 0)
    return max > 0 ? Math.ceil(max / 10) * 10 : 50
  }, [monthlyChartData])

  const chartSVG = useMemo(() => {
    const width = 460
    const height = 150
    const paddingLeft = 14
    const paddingRight = 14
    const paddingTop = 20
    const paddingBottom = 25
    const innerW = width - paddingLeft - paddingRight
    const innerH = height - paddingTop - paddingBottom

    const coords = monthlyChartData.map((d, i) => {
      const x = paddingLeft + (i / (monthlyChartData.length - 1)) * innerW
      const y = paddingTop + innerH - (d.amount / maxChartVal) * innerH
      return { x, y, ...d }
    })

    let pathD = ''
    coords.forEach((pt, i) => {
      if (i === 0) {
        pathD += `M ${pt.x} ${pt.y}`
      } else {
        const prev = coords[i - 1]
        const cp1x = prev.x + (pt.x - prev.x) / 2
        const cp1y = prev.y
        const cp2x = prev.x + (pt.x - prev.x) / 2
        const cp2y = pt.y
        pathD += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${pt.x} ${pt.y}`
      }
    })

    const last = coords[coords.length - 1]
    const first = coords[0]
    const areaD = `${pathD} L ${last.x} ${paddingTop + innerH} L ${first.x} ${paddingTop + innerH} Z`

    return { coords, pathD, areaD, width, height, innerH, innerW, paddingTop }
  }, [monthlyChartData, maxChartVal])

  /* ─── Donut Chart Calculations ─── */
  const donutData = useMemo(() => {
    const totalUnits = (stats.totalInUnits + stats.totalOutUnits)
    if (totalUnits <= 0) {
      return {
        total: 0,
        inUnits: 0,
        outUnits: 0,
        pctIn: 0,
        pctOut: 0,
        inStroke: 0,
        outStroke: 0,
        C: 251.32
      }
    }
    const inUnits = stats.totalInUnits
    const outUnits = stats.totalOutUnits
    const pctIn = Math.round((inUnits / totalUnits) * 100)
    const pctOut = 100 - pctIn

    const C = 251.32
    const inStroke = (inUnits / totalUnits) * C
    const outStroke = (outUnits / totalUnits) * C

    return {
      total: totalUnits,
      inUnits,
      outUnits,
      pctIn,
      pctOut,
      inStroke,
      outStroke,
      C
    }
  }, [stats])

  /* ─── Filtered & Sorted Movements ─── */
  const filtered = useMemo(() => {
    let result = [...movements]

    const q = search.trim().toLowerCase()
    if (q) {
      result = result.filter((m) => {
        const prod = products.find((p) => p.id === m.product_id)
        const pName = (prod?.name || '').toLowerCase()
        const pSku = (prod?.sku || '').toLowerCase()
        const reason = (m.reason || '').toLowerCase()
        const ref = (m.reference || '').toLowerCase()
        const resp = getMovementResponsible(m)
        const rName = (resp.name || '').toLowerCase()
        const rEmail = (resp.email || '').toLowerCase()
        return pName.includes(q) || pSku.includes(q) || reason.includes(q) || ref.includes(q) || rName.includes(q) || rEmail.includes(q)
      })
    }

    if (typeFilter !== 'ALL') {
      result = result.filter((m) => m.type === typeFilter)
    }

    if (responsibleFilter !== 'ALL') {
      result = result.filter((m) => {
        const resp = getMovementResponsible(m)
        const target = responsibleFilter.toLowerCase()
        return resp.name?.toLowerCase().includes(target) || resp.email?.toLowerCase().includes(target)
      })
    }

    if (datePreset === 'TODAY') {
      const startOfDay = new Date()
      startOfDay.setHours(0, 0, 0, 0)
      result = result.filter((m) => new Date(m.created_at) >= startOfDay)
    } else if (datePreset === 'WEEK') {
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      result = result.filter((m) => new Date(m.created_at) >= weekAgo)
    } else if (datePreset === 'MONTH') {
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      result = result.filter((m) => new Date(m.created_at) >= monthAgo)
    } else if (datePreset === 'CUSTOM') {
      if (dateFrom) {
        const fromD = new Date(dateFrom + 'T00:00:00')
        result = result.filter((m) => new Date(m.created_at) >= fromD)
      }
      if (dateTo) {
        const toD = new Date(dateTo + 'T23:59:59')
        result = result.filter((m) => new Date(m.created_at) <= toD)
      }
    }

    if (sortBy === 'recent') {
      result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    } else if (sortBy === 'oldest') {
      result.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    } else if (sortBy === 'highest') {
      result.sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0))
    } else if (sortBy === 'lowest') {
      result.sort((a, b) => (Number(a.quantity) || 0) - (Number(b.quantity) || 0))
    }

    return result
  }, [movements, products, sales, collaborators, search, typeFilter, responsibleFilter, datePreset, dateFrom, dateTo, sortBy])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, typeFilter, responsibleFilter, datePreset, dateFrom, dateTo, sortBy, pageSize])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const paginatedMovements = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, currentPage, pageSize])

  const getProduct = (id) => products.find((p) => p.id === id)
  const productName = (id) => getProduct(id)?.name || 'Producto no encontrado'
  const productSku = (id) => getProduct(id)?.sku || '—'
  const productUnit = (id) => getProduct(id)?.unit || 'uds.'

  const handleCopyRef = (ref, e) => {
    e?.stopPropagation()
    if (!ref) return
    navigator.clipboard.writeText(ref)
    setCopiedRef(ref)
    setTimeout(() => setCopiedRef(null), 2000)
  }

  const handleExportExcel = () => {
    const headers = ['Fecha', 'Hora', 'SKU', 'Producto', 'Tipo', 'Cantidad', 'Unidad', 'Responsable', 'Rol', 'Motivo / Concepto', 'Referencia']
    const rows = filtered.map((m) => {
      const prod = getProduct(m.product_id)
      const { date, time } = formatDateTime(m.created_at)
      const typeLabel = m.type === 'entrada' ? 'Ingreso' : 'Egreso'
      const qty = m.type === 'entrada' ? `+${m.quantity}` : `-${m.quantity}`
      const resp = getMovementResponsible(m)
      return [
        date,
        time,
        prod?.sku || '',
        `"${(prod?.name || 'Producto').replace(/"/g, '""')}"`,
        typeLabel,
        qty,
        prod?.unit || 'uds.',
        `"${resp.name.replace(/"/g, '""')}"`,
        `"${resp.role}"`,
        `"${(m.reason || '').replace(/"/g, '""')}"`,
        `"${(m.reference || '').replace(/"/g, '""')}"`
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kardex-movimientos-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleResetFilters = () => {
    setSearch('')
    setTypeFilter('ALL')
    setResponsibleFilter('ALL')
    setDatePreset('ALL')
    setDateFrom('')
    setDateTo('')
    setSortBy('recent')
  }

  const hasActiveFilters = search || typeFilter !== 'ALL' || responsibleFilter !== 'ALL' || datePreset !== 'ALL' || dateFrom || dateTo || sortBy !== 'recent'

  function openCreate() {
    navigate('/movimientos/nuevo')
  }

  /* ─── Helper: Determinar si un movimiento proviene de Venta/Compra (protegido contra edición/borrado) ─── */
  const isLockedMovement = (m) => {
    if (!m) return false
    const rsn = (m.reason || '').toLowerCase()
    const ref = (m.reference || '').trim()
    const isUuidRef = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)
    const isSaleOrigin = rsn === 'venta' || rsn.startsWith('venta ') || rsn.includes('venta #') || rsn.includes('anulación de venta') || rsn.includes('anulacion de venta')
    const isPurchaseOrigin = isUuidRef && (rsn.includes('compra') || rsn.includes('orden'))
    return isSaleOrigin || isPurchaseOrigin || (isUuidRef && m.type === 'salida')
  }

  function openEdit(m) {
    if (isLockedMovement(m)) return
    navigate(`/movimientos/editar/${m.id}`)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!form.product_id) {
      setError('Selecciona un producto del catálogo')
      return
    }
    const qty = Number(form.quantity)
    if (!qty || qty <= 0) {
      setError('La cantidad debe ser mayor a 0')
      return
    }

    const prod = products.find((p) => p.id === form.product_id)
    if (form.type === 'salida' && prod && !editing && qty > Number(prod.stock)) {
      setError(`Stock insuficiente. Intentas retirar ${qty} uds., pero solo hay ${prod.stock} disponibles en inventario.`)
      return
    }

    setSaving(true)
    try {
      const payload = {
        product_id: form.product_id,
        type: form.type,
        quantity: qty,
        reason: form.reason.trim() || (form.type === 'entrada' ? 'Ingreso manual' : 'Salida manual'),
        reference: form.reference.trim()
      }
      if (editing) await inventoryMovementsService.update(editing, payload)
      else await inventoryMovementsService.register(payload)
      setModalOpen(false)
      loadAll()
    } catch (err) {
      setError(err.message || 'No se pudo registrar la operación de stock')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    try {
      await inventoryMovementsService.remove(confirmDelete)
    } catch (err) {
      console.error(err)
    }
    setConfirmDelete(null)
    loadAll()
  }

  const selectedFormProduct = products.find((p) => p.id === form.product_id)
  const currentStock = selectedFormProduct ? Number(selectedFormProduct.stock) || 0 : 0
  const qtyInput = Number(form.quantity) || 0
  const projectedStock =
    form.type === 'entrada' ? currentStock + qtyInput : Math.max(currentStock - qtyInput, 0)

  return (
    <AppLayout title="Control de Movimientos de Inventario">
      <div className="space-y-6 max-w-[1440px] mx-auto pb-16">

        {/* ═════════════════════════════════════════════════════════
            SUCCESS TOAST NOTIFICATION FROM NEW/EDIT MOVEMENT
           ═════════════════════════════════════════════════════════ */}
        {notification && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 shadow-sm flex items-start justify-between gap-3 animate-slide-down">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-extrabold">{notification.title}</p>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/90 mt-0.5">{notification.description}</p>
              </div>
            </div>
            <button
              onClick={() => setNotification(null)}
              className="p-1 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            0. BREADCRUMB & HEADER ROW (SENIOR ENTERPRISE ARCHITECTURE)
           ═════════════════════════════════════════════════════════ */}
        <div className="space-y-3">
          {/* Breadcrumb */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
            <Home size={12} className="text-slate-400" />
            <span>/</span>
            <span>MÓDULO DE INVENTARIO</span>
            <span>/</span>
            <span>ALMACÉN CENTRAL</span>
            <span>/</span>
            <span className="text-[#1B4FD8] dark:text-blue-400">AUDITORÍA KARDEX & MOVIMIENTOS</span>
          </div>

          {/* Title & Actions Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-[26px] font-black text-slate-900 dark:text-white tracking-tight">
                  Movimientos de Inventario
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/40">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1B4FD8] animate-pulse" />
                  {movements.length} OPERACIONES REGISTRADAS
                </span>
              </div>
              <p className="hidden sm:block text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                Libro Kardex: Registro cronológico de ingresos, egresos, ventas y ajustes manuales en almacén.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
              {/* Toggle Metrics */}
              <button
                onClick={() => setShowMetrics((v) => !v)}
                className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer shadow-xs"
                title="Mostrar u ocultar métricas y analítica"
              >
                <TrendingUp size={15} className="text-slate-400 dark:text-zinc-400" />
                <span>{showMetrics ? 'KPIs' : 'Ver KPIs'}</span>
              </button>

              {/* Export Excel */}
              <button
                onClick={handleExportExcel}
                className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer shadow-xs"
                title="Descargar Kardex en formato CSV / Excel"
              >
                <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Exportar Excel</span>
                <span className="sm:hidden">Excel</span>
              </button>

              {/* Registrar Movimiento Primary Button */}
              <button
                onClick={openCreate}
                className="flex-1 sm:flex-none px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] active:scale-95 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/25 transition-all cursor-pointer"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>+ Movimiento</span>
              </button>
            </div>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            1. 4 TELEMETRY CARDS (2x2 en móvil)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 animate-fade-in">

            {/* Card 1: Movimientos Totales */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5 min-w-0 flex-1 mr-1 truncate">
                    <ArrowLeftRight size={13} className="text-[#1B4FD8] shrink-0" />
                    <span className="truncate">MOVIMIENTOS EN KARDEX</span>
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40 shrink-0 whitespace-nowrap">
                    <span className="hidden sm:inline">LIBRO AUDITADO</span>
                    <span className="sm:hidden">AUDITADO</span>
                  </span>
                </div>
                <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white tracking-tight mt-1">
                  {loading ? '…' : stats.totalCount}
                  <span className="text-xs font-sans font-normal text-slate-400 ml-1.5">operaciones</span>
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    {stats.entriesCount} ingresos
                  </span>
                  <span className="font-mono text-rose-500 dark:text-rose-400 font-semibold">
                    {stats.exitsCount} egresos
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5 flex">
                  <div
                    style={{ width: `${stats.totalCount > 0 ? (stats.entriesCount / stats.totalCount) * 100 : 50}%` }}
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-500"
                  />
                  <div
                    style={{ width: `${stats.totalCount > 0 ? (stats.exitsCount / stats.totalCount) * 100 : 50}%` }}
                    className="h-full bg-gradient-to-r from-rose-500 to-pink-500"
                  />
                </div>
              </div>
            </div>

            {/* Card 2: Entradas a Bodega */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5 min-w-0 flex-1 mr-1 truncate">
                    <ArrowDownLeft size={13} className="text-emerald-600 shrink-0" />
                    <span className="truncate">ENTRADAS A BODEGA</span>
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-900/40 shrink-0 whitespace-nowrap">
                    <span className="hidden sm:inline">ABASTECIMIENTO</span>
                    <span className="sm:hidden">ABASTEC.</span>
                  </span>
                </div>
                <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-tight mt-1">
                  {loading ? '…' : `+${fmtN(stats.totalInUnits)}`}
                  <span className="text-xs font-sans font-normal text-slate-400 ml-1.5">uds.</span>
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <TrendingUp size={12} /> {stats.entriesCount} operaciones
                  </span>
                  <span className="font-mono text-slate-400">100% verificado</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 w-full" />
                </div>
              </div>
            </div>

            {/* Card 3: Salidas / Mermas */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5 min-w-0 flex-1 mr-1 truncate">
                    <ArrowUpRight size={13} className="text-rose-600 shrink-0" />
                    <span className="truncate">SALIDAS Y MERMAS</span>
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200/60 dark:border-rose-900/40 shrink-0 whitespace-nowrap">
                    <span className="hidden sm:inline">DESPACHO / MERMA</span>
                    <span className="sm:hidden">DESPACHO</span>
                  </span>
                </div>
                <div className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400 tracking-tight mt-1">
                  {loading ? '…' : `-${fmtN(stats.totalOutUnits)}`}
                  <span className="text-xs font-sans font-normal text-slate-400 ml-1.5">uds.</span>
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <TrendingDown size={12} /> {stats.exitsCount} operaciones
                  </span>
                  <span className="font-mono text-slate-400">Kardex restado</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-rose-500 to-pink-500 w-full" />
                </div>
              </div>
            </div>

            {/* Card 4: Balance Operativo */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5 min-w-0 flex-1 mr-1 truncate">
                    <Package size={13} className="text-[#5550F2] shrink-0" />
                    <span className="truncate">BALANCE OPERATIVO</span>
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-[#5550F2] dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200/60 dark:border-purple-900/40 shrink-0 whitespace-nowrap">
                    NET FLOW
                  </span>
                </div>
                <div className={`text-2xl font-bold font-mono tracking-tight mt-1 ${
                  stats.netBalance > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : stats.netBalance < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}>
                  {loading ? '…' : `${stats.netBalance >= 0 ? `+${fmtN(stats.netBalance)}` : fmtN(stats.netBalance)}`}
                  <span className="text-xs font-sans font-normal text-slate-400 ml-1.5">uds.</span>
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>Diferencial neto</span>
                  <span className="font-mono font-bold text-[#5550F2] dark:text-purple-400">
                    {stats.netBalance >= 0 ? 'Superávit (+)' : 'Déficit (-)'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 w-full" />
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (CHART, DONUT, ACCIONES RÁPIDAS)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-in">
            
            {/* Card 1: Flujo Operativo de Kardex (Area Chart SVG) */}
            <div className="lg:col-span-6 xl:col-span-5 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  <BarChart2 size={16} className="text-[#1B4FD8] shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                    Flujo de Movimientos & Trazabilidad
                  </h3>
                </div>
                <div className="w-[148px] shrink-0">
                  <CustomSelect
                    compact
                    align="right"
                    searchable={false}
                    value={chartPeriod}
                    onChange={(e) => setChartPeriod(e.target.value)}
                    options={[
                      { value: '6MONTHS', label: 'Últimos 6 meses' },
                      { value: '30DAYS', label: 'Últimos 30 días' },
                      { value: 'WEEK', label: 'Esta semana' }
                    ]}
                  />
                </div>
              </div>

              <div className="relative pt-6 pb-2 w-full">
                <div className="absolute top-0 right-4 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[10.5px] font-bold">
                  <span>Pico: {Math.max(...monthlyChartData.map((d) => d.amount))} operaciones</span>
                  <span className="text-emerald-500 font-extrabold">↑</span>
                </div>

                <svg
                  viewBox={`0 0 ${chartSVG.width} ${chartSVG.height}`}
                  className="w-full h-auto overflow-visible"
                >
                  <defs>
                    <linearGradient id="areaGradientKdx" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1B4FD8" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="#1B4FD8" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = chartSVG.paddingTop + chartSVG.innerH * (1 - ratio)
                    return (
                      <g key={idx}>
                        <line
                          x1={10}
                          y1={y}
                          x2={chartSVG.width - 10}
                          y2={y}
                          stroke="currentColor"
                          strokeDasharray="4 4"
                          className="text-slate-100 dark:text-zinc-800/80"
                          strokeWidth="1"
                        />
                      </g>
                    )
                  })}

                  <path d={chartSVG.areaD} fill="url(#areaGradientKdx)" />

                  <path
                    d={chartSVG.pathD}
                    fill="none"
                    stroke="#1B4FD8"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />

                  {chartSVG.coords.map((pt, idx) => (
                    <g key={idx} className="group cursor-pointer">
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="3.5"
                        fill="#FFFFFF"
                        stroke="#1B4FD8"
                        strokeWidth="2.5"
                        className="transition-all duration-200 group-hover:r-5"
                      />
                      <text
                        x={pt.x}
                        y={chartSVG.height - 4}
                        textAnchor="middle"
                        className="text-[10px] font-bold fill-slate-400 dark:fill-zinc-500"
                      >
                        {pt.month}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                <span>
                  Volumen medio: <strong className="text-slate-700 dark:text-zinc-200 font-mono">{(stats.totalCount / (monthlyChartData.length || 1)).toFixed(1)} op / mes</strong>
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Trazabilidad activa
                </span>
              </div>
            </div>

            {/* Card 2: Proporción de Flujo de Stock (Donut Chart SVG) */}
            <div className="lg:col-span-6 xl:col-span-4 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <PieChart size={16} className="text-[#5550F2] shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                    Proporción de Existencias
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {fmtN(donutData.total)} uds. movilizadas
                </span>
              </div>

              <div className="flex items-center justify-center py-2">
                <div className="relative w-36 h-36">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="currentColor"
                      strokeWidth="11"
                      className="text-slate-100 dark:text-zinc-800"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#10B981"
                      strokeWidth="11"
                      strokeDasharray={`${donutData.inStroke} ${donutData.C}`}
                      strokeDashoffset="0"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#F43F5E"
                      strokeWidth="11"
                      strokeDasharray={`${donutData.outStroke} ${donutData.C}`}
                      strokeDashoffset={-donutData.inStroke}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-black font-mono text-slate-900 dark:text-white leading-none">
                      {donutData.pctIn}%
                    </span>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mt-0.5">
                      Entradas
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-zinc-800 text-[11px]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-slate-600 dark:text-zinc-300 font-medium">Entradas a bodega</span>
                  </div>
                  <span className="font-mono font-bold text-slate-800 dark:text-white">
                    +{fmtN(donutData.inUnits)} uds. ({donutData.pctIn}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span className="text-slate-600 dark:text-zinc-300 font-medium">Salidas / Mermas</span>
                  </div>
                  <span className="font-mono font-bold text-slate-800 dark:text-white">
                    -{fmtN(donutData.outUnits)} uds. ({donutData.pctOut}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3: Acciones Rápidas (Matriz 2x2) */}
            <div className="lg:col-span-12 xl:col-span-3 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles size={16} className="text-amber-500 shrink-0" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                      Acciones Rápidas
                    </h3>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mb-3">
                  Accesos directos de control de almacén y kardex.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={openCreate}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-[#1B4FD8] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Plus size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Ajuste Manual</p>
                    <p className="text-[10px] text-slate-400">Ingreso / Egreso</p>
                  </button>

                  <button
                    onClick={() => navigate('/compras/nueva')}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Truck size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Nueva Compra</p>
                    <p className="text-[10px] text-slate-400">Abastecimiento</p>
                  </button>

                  <button
                    onClick={handleExportExcel}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-purple-50 dark:bg-purple-900/40 text-[#5550F2] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <FileSpreadsheet size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Exportar CSV</p>
                    <p className="text-[10px] text-slate-400">Descargar Kardex</p>
                  </button>

                  <button
                    onClick={() => navigate('/productos')}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-900/40 text-amber-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Boxes size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Catálogo SKUs</p>
                    <p className="text-[10px] text-slate-400">Ver inventario</p>
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-400 mt-2">
                <span>Auditoría de almacén</span>
                <span className="text-[#1B4FD8] dark:text-blue-400 font-bold font-mono">ERP v2.4</span>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            3. CONTROL & FILTER SUITE (AUDITORÍA & KARDEX)
           ═════════════════════════════════════════════════════════ */}
        <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs space-y-3">
          
          {/* Main search and sort */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            
            {/* Search Input */}
            <div className="relative flex-1 w-full">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200/80 dark:border-zinc-700 rounded-xl pl-10 pr-9 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-900 focus:border-[#1B4FD8] transition-all outline-none font-medium"
                placeholder="Buscar por producto, código SKU, motivo, responsable o referencia..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Sort & Quick Controls */}
            <div className="flex flex-wrap items-center gap-2">
              
              {/* Filter by Responsible */}
              <div className="w-[170px] sm:w-[190px] shrink-0">
                <CustomSelect
                  compact
                  icon={User}
                  value={responsibleFilter}
                  onChange={(e) => setResponsibleFilter(e.target.value)}
                  options={[
                    { value: 'ALL', label: 'Responsable: Todos' },
                    ...collaborators.map((u) => ({
                      value: u.email || u.full_name,
                      label: u.full_name || u.email?.split('@')[0],
                      sublabel: u.role || 'empleado'
                    })),
                    { value: 'Asistente IA', label: 'Asistente IA' }
                  ]}
                />
              </div>

              {/* Sort selector */}
              <div className="w-[155px] shrink-0">
                <CustomSelect
                  compact
                  icon={ArrowUpDown}
                  searchable={false}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  options={[
                    { value: 'recent', label: 'Más recientes' },
                    { value: 'oldest', label: 'Más antiguos' },
                    { value: 'highest', label: 'Mayor volumen' },
                    { value: 'lowest', label: 'Menor volumen' }
                  ]}
                />
              </div>

              {/* View Switch: Table vs Grid */}
              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl border border-slate-200/80 dark:border-zinc-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Vista en lista ejecutiva"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-zinc-900 text-[#1B4FD8] dark:text-blue-400 shadow-2xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <List size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista en tarjetas"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-zinc-900 text-[#1B4FD8] dark:text-blue-400 shadow-2xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid size={15} />
                </button>
              </div>

              {/* Reset filter button if active */}
              {hasActiveFilters && (
                <button
                  onClick={handleResetFilters}
                  className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-500/20 bg-rose-50/50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Restablecer todos los filtros"
                >
                  <RefreshCw size={12} />
                  <span>Limpiar</span>
                </button>
              )}

            </div>
          </div>

          {/* Secondary Filter Row: Type Pills & Date Audit Range */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
            
            {/* Type Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
              <span className="text-[11px] font-bold uppercase text-slate-400 dark:text-zinc-500 mr-1 shrink-0 flex items-center gap-1">
                <Filter size={12} /> Tipo:
              </span>

              {[
                { id: 'ALL', label: `Todos (${movements.length})` },
                { id: 'entrada', label: `Ingresos (${stats.entriesCount})`, dot: 'bg-emerald-500' },
                { id: 'salida', label: `Egresos (${stats.exitsCount})`, dot: 'bg-rose-500' },
              ].map((tab) => {
                const active = typeFilter === tab.id
                return (
                  <button
                    key={tab.id}
                    onClick={() => setTypeFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap shrink-0 text-xs flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-[#1B4FD8] text-white shadow-xs'
                        : 'bg-slate-100/80 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {tab.dot && <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} />}
                    <span>{tab.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Date Range Audit Presets & Custom Pickers */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase text-slate-400 dark:text-zinc-500 flex items-center gap-1">
                <Calendar size={12} /> Período:
              </span>

              {[
                { id: 'ALL', label: 'Todo' },
                { id: 'TODAY', label: 'Hoy' },
                { id: 'WEEK', label: '7 días' },
                { id: 'MONTH', label: 'Este Mes' },
              ].map((p) => {
                const active = datePreset === p.id
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setDatePreset(p.id)
                      setDateFrom('')
                      setDateTo('')
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold shadow-2xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {p.label}
                  </button>
                )
              })}

              {/* Custom Date Pickers */}
              <div className="flex items-center gap-1.5 pl-1">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value)
                    setDatePreset('CUSTOM')
                  }}
                  className="bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs text-slate-700 dark:text-zinc-200 outline-none"
                  title="Fecha inicial"
                />
                <span className="text-slate-400 text-xs">a</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value)
                    setDatePreset('CUSTOM')
                  }}
                  className="bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs text-slate-700 dark:text-zinc-200 outline-none"
                  title="Fecha final"
                />
              </div>

            </div>

          </div>

        </div>

        {/* ═════════════════════════════════════════════════════════
            4. REDESIGNED KARDEX: STREAMLINED TABLE OR EXECUTIVE CARDS
           ═════════════════════════════════════════════════════════ */}
        {loading ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-16 flex flex-col items-center justify-center text-center shadow-xs">
            <div className="w-10 h-10 rounded-full border-2 border-blue-600 border-t-transparent animate-spin mb-3" />
            <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">Cargando libro mayor de movimientos…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-8 shadow-xs">
            <EmptyState
              icon={ArrowLeftRight}
              title="Sin movimientos registrados"
              description={
                hasActiveFilters
                  ? 'No se encontraron movimientos que coincidan con los filtros seleccionados.'
                  : 'Registra entradas o salidas manuales para ajustar existencias de tu inventario.'
              }
              action={
                hasActiveFilters ? (
                  <button onClick={handleResetFilters} className="btn-secondary text-xs">
                    Restablecer filtros
                  </button>
                ) : (
                  <button onClick={openCreate} className="btn-primary text-xs">
                    <Plus size={15} /> Registrar movimiento
                  </button>
                )
              }
            />
          </div>
        ) : viewMode === 'grid' ? (
          /* ─── 4A. EXECUTIVE CARDS VIEW (GRID) ─── */
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedMovements.map((m) => {
                const isEntry = m.type === 'entrada'
                const prod = getProduct(m.product_id)
                const { date, time } = formatDateTime(m.created_at)
                const isUUID = m.reference && m.reference.length > 16 && m.reference.includes('-')
                const shortRef = isUUID ? `#${m.reference.slice(-6).toUpperCase()}` : (m.reference ? `#${m.reference}` : null)
                const resp = getMovementResponsible(m)

                return (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-card hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between group"
                  >
                    <div>
                      {/* Top: Product thumbnail + Title + Operation badge */}
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 min-w-[48px] min-h-[48px] max-w-[48px] max-h-[48px] rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                            {prod?.image_url ? (
                              <img
                                src={prod.image_url}
                                alt={prod.name}
                                className="w-full h-full max-w-full max-h-full object-contain"
                                onError={(e) => { e.currentTarget.style.display = 'none' }}
                              />
                            ) : (
                              <Package size={22} className="text-slate-400 dark:text-zinc-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base leading-snug truncate" title={prod?.name}>
                              {prod?.name || 'Producto no encontrado'}
                            </h4>
                            <span className="font-mono text-[10.5px] font-bold text-slate-500 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md inline-block mt-0.5">
                              {prod?.sku || 'S/SKU'}
                            </span>
                          </div>
                        </div>

                        {/* Operation Tag */}
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                          isEntry
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                        }`}>
                          {isEntry ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                          <span>{isEntry ? 'Ingreso' : 'Egreso'}</span>
                        </span>
                      </div>

                      {/* Quantity & Impact Card */}
                      <div className={`p-3.5 rounded-xl border mb-3 flex items-center justify-between ${
                        isEntry
                          ? 'bg-emerald-50/60 dark:bg-emerald-500/5 border-emerald-200/80 dark:border-emerald-500/20'
                          : 'bg-rose-50/60 dark:bg-rose-500/5 border-rose-200/80 dark:border-rose-500/20'
                      }`}>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-400 block mb-0.5">
                            Variación de Stock
                          </span>
                          <span className={`font-mono font-black text-xl sm:text-2xl ${
                            isEntry ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {isEntry ? `+${m.quantity}` : `-${m.quantity}`}{' '}
                            <span className="text-xs font-normal text-slate-400">
                              {prod?.unit || 'uds.'}
                            </span>
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="text-[10.5px] font-bold text-slate-500 dark:text-zinc-400 block">
                            {m.reason || (isEntry ? 'Ingreso de almacén' : 'Salida manual')}
                          </span>
                          {shortRef && (
                            <button
                              type="button"
                              onClick={(e) => handleCopyRef(m.reference, e)}
                              className="inline-flex items-center gap-1 font-mono text-[10px] bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-1.5 py-0.5 rounded text-slate-600 dark:text-zinc-300 mt-1 cursor-pointer"
                              title="Copiar referencia"
                            >
                              <span>{shortRef}</span>
                              {copiedRef === m.reference ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} className="text-slate-400" />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom: Date, Responsable, Actions */}
                    <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">
                          {resp.initials}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800 dark:text-zinc-200 text-xs truncate max-w-[120px]">
                            {resp.name}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">
                            {date} · {time}
                          </p>
                        </div>
                      </div>

                      {isLockedMovement(m) ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 text-[10px] font-semibold"
                          title="Movimiento vinculado a venta/compra. Para revertirlo anula el comprobante en Ventas."
                        >
                          <Lock size={11} /> Protegido
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEdit(m)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="Editar registro"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => setConfirmDelete(m)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Eliminar y revertir stock"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                <span>
                  Mostrando {((currentPage - 1) * pageSize) + 1} a {Math.min(currentPage * pageSize, filtered.length)} de {filtered.length} operaciones
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="px-3 py-1 font-mono font-bold text-slate-900 dark:text-white">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ─── 4B. STREAMLINED EXECUTIVE TABLE VIEW (SUPER CLEAN) ─── */
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            {/* Mobile Kardex Card List (md:hidden) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-zinc-800 p-3 space-y-3">
              {paginatedMovements.map((m) => {
                const isEntry = m.type === 'entrada'
                const prod = getProduct(m.product_id)
                const { date, time } = formatDateTime(m.created_at)

                return (
                  <div key={m.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0">
                          {prod?.image_url ? (
                            <img src={prod.image_url} alt={prod.name} className="w-full h-full object-contain" />
                          ) : (
                            <Package size={16} className="text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white text-xs truncate">
                            {prod?.name || 'Producto'}
                          </p>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {prod?.sku || 'S/SKU'} · {m.reason || (isEntry ? 'Ingreso' : 'Salida')}
                          </span>
                        </div>
                      </div>

                      <span className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md shrink-0 ${
                        isEntry
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                      }`}>
                        {isEntry ? `+${m.quantity}` : `-${m.quantity}`} {prod?.unit || 'uds.'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 pt-1 border-t border-slate-50 dark:border-zinc-850">
                      <span>{date} · {time}</span>
                      {isLockedMovement(m) ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 text-[10px] font-semibold"
                          title="Movimiento vinculado a venta/compra. No editable."
                        >
                          <Lock size={10} /> Protegido
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="text-slate-500 hover:text-[#1B4FD8] p-1"
                            title="Editar"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(m)}
                            className="text-slate-400 hover:text-rose-600 p-1"
                            title="Eliminar"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-800/50 text-[11px] font-bold text-slate-400 dark:text-zinc-400 uppercase tracking-wider">
                    <th className="py-4 px-5">Artículo / Producto Afectado</th>
                    <th className="py-4 px-4 text-center">Tipo de Movimiento</th>
                    <th className="py-4 px-4 text-right">Variación / Cantidad</th>
                    <th className="py-4 px-4">Fecha y Registro</th>
                    <th className="py-4 px-4">Responsable</th>
                    <th className="py-4 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                  {paginatedMovements.map((m) => {
                    const isEntry = m.type === 'entrada'
                    const prod = getProduct(m.product_id)
                    const { date, time } = formatDateTime(m.created_at)
                    const isUUID = m.reference && m.reference.length > 16 && m.reference.includes('-')
                    const shortRef = isUUID ? `#${m.reference.slice(-6).toUpperCase()}` : (m.reference ? `#${m.reference}` : null)
                    const resp = getMovementResponsible(m)

                    return (
                      <tr
                        key={m.id}
                        className="hover:bg-blue-50/20 dark:hover:bg-zinc-800/40 transition-colors group"
                      >
                        {/* 1. Producto + SKU + Concepto integrado (Espacioso y limpio) */}
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3.5 min-w-[260px]">
                            <div className="w-12 h-12 min-w-[48px] min-h-[48px] max-w-[48px] max-h-[48px] rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                              {prod?.image_url ? (
                                <img
                                  src={prod.image_url}
                                  alt={prod.name}
                                  className="w-full h-full max-w-full max-h-full object-contain"
                                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                                />
                              ) : (
                                <Package size={20} className="text-slate-400 dark:text-zinc-500" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-extrabold text-slate-900 dark:text-white text-sm truncate leading-snug" title={prod?.name}>
                                {prod?.name || 'Producto no encontrado'}
                              </p>
                              
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                                  {prod?.sku || 'S/SKU'}
                                </span>
                                
                                <span className="text-slate-300 dark:text-zinc-600">·</span>

                                <span className="text-xs text-slate-600 dark:text-zinc-300 font-medium">
                                  {m.reason || (isEntry ? 'Ingreso de almacén' : 'Salida manual')}
                                </span>

                                {shortRef && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleCopyRef(m.reference, e)}
                                    className="font-mono text-[10.5px] bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 text-slate-600 dark:text-zinc-300 px-1.5 py-0.2 rounded border border-slate-200 dark:border-zinc-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                                    title={`Copiar referencia ${m.reference}`}
                                  >
                                    <span>{shortRef}</span>
                                    {copiedRef === m.reference ? (
                                      <Check size={10} className="text-emerald-500" />
                                    ) : (
                                      <Copy size={10} className="text-slate-400" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 2. Tipo de Movimiento (Elegante badge con degradado) */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shadow-2xs ${
                            isEntry
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                          }`}>
                            {isEntry ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                            <span>{isEntry ? 'Ingreso a Bodega' : 'Egreso / Despacho'}</span>
                          </span>
                        </td>

                        {/* 3. Cantidad Afectada (Destacada en mono) */}
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <p className={`font-mono font-black text-base sm:text-lg leading-none ${
                            isEntry ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {isEntry ? `+${m.quantity}` : `-${m.quantity}`}
                          </p>
                          <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block mt-0.5">
                            {prod?.unit || 'uds.'}
                          </span>
                        </td>

                        {/* 4. Fecha & Hora */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          <p className="font-bold text-slate-800 dark:text-zinc-200 text-xs">
                            {date}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 flex items-center gap-1 mt-0.5">
                            <Clock size={11} /> {time}
                          </p>
                        </td>

                        {/* 5. Responsable */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {resp.isAi ? (
                              <div className="w-7 h-7 rounded-full overflow-hidden border border-emerald-300 dark:border-emerald-700 shadow-xs shrink-0 bg-slate-100">
                                <img src="/assistant-avatar.jpg" alt="Asistente IA" className="w-full h-full object-cover object-top" />
                              </div>
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0 shadow-xs">
                                {resp.initials}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 dark:text-zinc-200 text-xs truncate max-w-[130px]" title={resp.name}>
                                {resp.name}
                              </p>
                              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                {getRoleLabel(resp.role, resp.isAi)}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 6. Acciones */}
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          {isLockedMovement(m) ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 text-[11px] font-semibold border border-slate-200/70 dark:border-zinc-700"
                              title="Movimiento generado por una venta o compra. No se puede editar ni eliminar manualmente."
                            >
                              <Lock size={12} /> Protegido
                            </span>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openEdit(m)}
                                title="Editar registro"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                onClick={() => setConfirmDelete(m)}
                                title="Eliminar y revertir stock"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Table Footer & Pagination */}
            <div className="p-4 bg-slate-50/70 dark:bg-zinc-800/40 border-t border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
              <div className="flex items-center gap-3">
                <span>
                  Mostrando <strong className="text-slate-900 dark:text-white">{Math.min(filtered.length, (currentPage - 1) * pageSize + 1)}</strong> a <strong className="text-slate-900 dark:text-white">{Math.min(filtered.length, currentPage * pageSize)}</strong> de <strong className="text-slate-900 dark:text-white">{filtered.length}</strong> operaciones
                </span>

                <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-zinc-700">
                  <span className="text-[11px] text-slate-400">Filas:</span>
                  <div className="w-[70px]">
                    <CustomSelect
                      compact
                      align="right"
                      searchable={false}
                      value={String(pageSize)}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      options={[
                        { value: '10', label: '10' },
                        { value: '25', label: '25' },
                        { value: '50', label: '50' },
                        { value: '100', label: '100' }
                      ]}
                    />
                  </div>
                </div>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
                    title="Página anterior"
                  >
                    <ChevronLeft size={15} />
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }).map((_, i) => {
                      const pageNum = i + 1
                      if (
                        pageNum === 1 ||
                        pageNum === totalPages ||
                        (pageNum >= currentPage - 1 && pageNum <= currentPage + 1)
                      ) {
                        return (
                          <button
                            key={pageNum}
                            onClick={() => setCurrentPage(pageNum)}
                            className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              currentPage === pageNum
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                            }`}
                          >
                            {pageNum}
                          </button>
                        )
                      }
                      if (pageNum === currentPage - 2 || pageNum === currentPage + 2) {
                        return <span key={pageNum} className="text-slate-400 px-0.5">…</span>
                      }
                      return null
                    })}
                  </div>

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
                    title="Página siguiente"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* ═════════════════════════════════════════════════════════
          5. CREATE / EDIT MOVEMENT MODAL
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Movimiento de Almacén' : 'Registrar Operación de Stock'}
        width="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-slate-900 dark:text-white">
          
          {/* Movement Type Toggle */}
          <div>
            <label className="label">Tipo de Operación *</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'entrada' })}
                className={`py-3 px-4 rounded-2xl text-xs sm:text-sm font-bold border transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  form.type === 'entrada'
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-500/30 ring-2 ring-emerald-100 dark:ring-emerald-500/20 shadow-xs'
                    : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-700'
                }`}
              >
                <ArrowDownLeft size={16} className="text-emerald-600 dark:text-emerald-400" />
                <span>Ingreso (+ Entrada)</span>
              </button>

              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'salida' })}
                className={`py-3 px-4 rounded-2xl text-xs sm:text-sm font-bold border transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  form.type === 'salida'
                    ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-500/30 ring-2 ring-rose-100 dark:ring-rose-500/20 shadow-xs'
                    : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-700'
                }`}
              >
                <ArrowUpRight size={16} className="text-rose-600 dark:text-rose-400" />
                <span>Egreso (- Salida)</span>
              </button>
            </div>
          </div>

          {/* Product Select */}
          <div>
            <label className="label">Producto Afectado *</label>
            <CustomSelect
              required
              placeholder="Selecciona un producto del catálogo…"
              value={form.product_id}
              onChange={(e) => setForm({ ...form, product_id: e.target.value })}
              options={products
                .filter((p) => !p.is_kit)
                .map((p) => ({
                  value: p.id,
                  label: p.name,
                  sublabel: `SKU: ${p.sku}`,
                  badge: `${p.stock} ${p.unit || 'uds.'}`
                }))}
            />
          </div>

          {/* Quantity with Quick Increment Buttons */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="label mb-0">Cantidad de Unidades *</label>
              <div className="flex items-center gap-1">
                {[1, 5, 10, 50].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => {
                      const cur = Number(form.quantity) || 0
                      setForm({ ...form, quantity: String(cur + inc) })
                    }}
                    className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                  >
                    +{inc}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min="1"
              className="field font-mono font-black text-slate-900 dark:text-white text-base dark:bg-zinc-900 dark:border-zinc-700"
              placeholder="Ej. 10"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              required
            />
          </div>

          {/* Real-time Dynamic Stock Projection Box */}
          {selectedFormProduct && qtyInput > 0 && (
            <div className="bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 rounded-2xl p-4 space-y-2 text-xs">
              <p className="font-bold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                <TrendingUp size={14} className="text-blue-600" />
                <span>Simulación de Impacto en Almacén:</span>
              </p>
              <div className="grid grid-cols-3 gap-2 text-center pt-1 font-mono">
                <div className="p-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200/60 dark:border-zinc-700">
                  <span className="text-[10px] text-slate-400 block uppercase">Stock Actual</span>
                  <strong className="text-slate-800 dark:text-zinc-200 font-bold">{currentStock} {selectedFormProduct.unit}</strong>
                </div>
                <div className="p-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200/60 dark:border-zinc-700">
                  <span className="text-[10px] text-slate-400 block uppercase">Operación</span>
                  <strong className={form.type === 'entrada' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    {form.type === 'entrada' ? `+${qtyInput}` : `-${qtyInput}`} {selectedFormProduct.unit}
                  </strong>
                </div>
                <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200/60 dark:border-blue-500/20">
                  <span className="text-[10px] text-blue-500 dark:text-blue-400 block uppercase font-bold">Proyectado</span>
                  <strong className="text-blue-600 dark:text-blue-400 font-black">{projectedStock} {selectedFormProduct.unit}</strong>
                </div>
              </div>
            </div>
          )}

          {/* Reason & Quick Chips */}
          <div>
            <label className="label">Motivo o Justificación</label>
            <input
              className="field mb-2 dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
              placeholder="Ej. Ingreso de lote mensual, merma en almacén, reconteo..."
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-bold text-slate-400">Sugerencias:</span>
              {QUICK_REASONS[form.type].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setForm({ ...form, reason: r })}
                  className="text-[11px] bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Reference / Document Code */}
          <div>
            <label className="label">N° de Documento / Referencia (Opcional)</label>
            <input
              className="field font-mono dark:bg-zinc-900 dark:border-zinc-700 dark:text-white"
              placeholder="Ej. GUIA-00234, FACT-881, TICKET-99"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </div>

          {error && (
            <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl p-3 flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-md shadow-blue-500/25 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Guardando…' : editing ? 'Guardar Cambios' : 'Confirmar Movimiento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ═════════════════════════════════════════════════════════
          6. CONFIRM DELETE & REVERT STOCK MODAL
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar Registro y Revertir Stock"
        width="max-w-md"
      >
        {confirmDelete && (
          <div className="space-y-4 text-slate-900 dark:text-white">
            <div className="bg-slate-50 dark:bg-zinc-800/50 rounded-2xl p-4 space-y-2.5 text-xs border border-slate-200 dark:border-zinc-700">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Producto:</span>
                <strong className="text-slate-900 dark:text-white font-bold text-right truncate max-w-[200px]">
                  {productName(confirmDelete.product_id)}
                </strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Tipo de movimiento:</span>
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  confirmDelete.type === 'entrada'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                }`}>
                  {confirmDelete.type === 'entrada' ? 'Ingreso (+ Entrada)' : 'Egreso (- Salida)'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Cantidad afectada:</span>
                <strong className="font-mono text-slate-900 dark:text-white font-black text-sm">
                  {confirmDelete.quantity} {productUnit(confirmDelete.product_id)}
                </strong>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2.5">
              <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Efecto en inventario:</p>
                <p className="mt-0.5">
                  Esta acción eliminará el registro histórico y <strong>revertirá automáticamente el stock</strong> de este artículo en tu almacén.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Eliminar y Revertir
              </button>
            </div>
          </div>
        )}
      </Modal>

    </AppLayout>
  )
}
