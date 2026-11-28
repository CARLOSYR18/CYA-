import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Users, Activity, ShoppingCart, Package, ArrowUpRight, ArrowDownLeft,
  ArrowLeftRight, Clock, Search, Calendar, FileSpreadsheet, Eye, Filter,
  UserCheck, ShieldCheck, DollarSign, CheckCircle2, ChevronRight, RefreshCw,
  X, AlertCircle, ShoppingBag, ArrowUpDown, ChevronLeft, Home, TrendingUp,
  BarChart2, PieChart, Sparkles, LayoutGrid, List, Award, Copy, Check,
  ChevronDown, Layers, Box, CheckCircle, Plus, Boxes, Truck
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import CustomSelect from '../components/ui/CustomSelect'
import { salesService } from '../services/salesService'
import { inventoryMovementsService } from '../services/inventoryMovementsService'
import { productsService } from '../services/productsService'
import { purchasesService } from '../services/purchasesService'
import { usersService } from '../services/usersService'
import { useAuth } from '../context/AuthContext'
import { getDisplayUserName, getInitials, getRoleLabel, resolveCompanyOwner } from '../lib/userDisplay'

function formatMoney(amount, currency = 'S/') {
  return `${currency} ${(Number(amount) || 0).toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

function formatExactDate(dateStr) {
  if (!dateStr) return { date: '—', time: '' }
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return { date: String(dateStr), time: '' }
  const date = d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })
  const time = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true })
  return { date, time }
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000)
  if (diffSec < 60) return 'Hace unos segundos'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `Hace ${diffMin} min`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `Hace ${diffHours} h`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return 'Ayer'
  return `Hace ${diffDays} días`
}

const AVATAR_PALETTES = [
  'from-blue-600 to-indigo-700',
  'from-purple-600 to-indigo-600',
  'from-emerald-600 to-teal-700',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-cyan-600 to-blue-700'
]

function getAvatarGradient(name = '') {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash += name.charCodeAt(i)
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length]
}

export default function EmployeeActivity() {
  const navigate = useNavigate()
  const { user: currentAuthUser } = useAuth()

  const [sales, setSales] = useState(() => salesService.getCached?.() || [])
  const [movements, setMovements] = useState(() => inventoryMovementsService.getCached?.() || [])
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [purchases, setPurchases] = useState(() => purchasesService.getCached?.() || [])
  const [collaborators, setCollaborators] = useState(() => usersService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !salesService.hasCache?.() && !inventoryMovementsService.hasCache?.())

  // Executive state
  const [showMetrics, setShowMetrics] = useState(true)
  const [chartPeriod, setChartPeriod] = useState('6MONTHS')
  const [viewMode, setViewMode] = useState('table') // 'table' | 'grid'
  const [copiedRef, setCopiedRef] = useState(null)

  // Filters
  const [selectedUser, setSelectedUser] = useState('ALL')
  const [actionFilter, setActionFilter] = useState('ALL') // 'ALL' | 'VENTA' | 'SALIDA' | 'ENTRADA'
  const [periodPreset, setPeriodPreset] = useState('ALL') // 'ALL' | 'TODAY' | '7DAYS' | 'MONTH'
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Detail Modal
  const [detailItem, setDetailItem] = useState(null)

  const loadAll = async (options = {}) => {
    if (!salesService.hasCache?.() && !inventoryMovementsService.hasCache?.() && !options?.silent) {
      setLoading(true)
    }
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 12000)

    try {
      const [s, m, p, pur, u] = await Promise.all([
        salesService.list(options).catch(() => []),
        inventoryMovementsService.list(options).catch(() => []),
        productsService.list(options).catch(() => []),
        purchasesService.list(options).catch(() => []),
        usersService.list().catch(() => [])
      ])
      setSales(s || [])
      setMovements(m || [])
      setProducts(p || [])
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
      if (!tbl || ['sales', 'inventory_movements', 'products', 'purchases'].includes(tbl)) {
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

  // Product map helper
  const productMap = useMemo(() => {
    const map = {}
    products.forEach((p) => { map[p.id] = p })
    return map
  }, [products])

  // Build unified Activity Log from Sales & Inventory Movements
  const unifiedActivities = useMemo(() => {
    const list = []

    // 1. Process Sales activities
    sales.forEach((sale) => {
      let matchedUser = collaborators.find(
        (u) => (sale.user_id && String(u.id) === String(sale.user_id)) ||
               (u.email && (sale.seller_name?.toLowerCase() === u.email.toLowerCase() || sale.notes?.toLowerCase().includes(u.email.toLowerCase()))) ||
               (u.full_name && sale.seller_name?.toLowerCase() === u.full_name.toLowerCase())
      )

      if (!matchedUser && sale.user_id && currentAuthUser && String(currentAuthUser.id) === String(sale.user_id)) {
        matchedUser = currentAuthUser
      }

      const sellerIsOwner =
        !matchedUser &&
        ownerAdmin.email &&
        sale.seller_name?.toLowerCase() === ownerAdmin.email.toLowerCase()

      const userRole = matchedUser?.role || (sellerIsOwner || !sale.seller_name || sale.seller_name.toLowerCase() === 'admin' ? 'admin' : 'empleado')
      const userName = matchedUser
        ? getDisplayUserName(matchedUser)
        : sellerIsOwner
        ? ownerAdmin.name
        : getDisplayUserName({ full_name: sale.seller_name, email: sale.seller_name?.includes('@') ? sale.seller_name : '', role: userRole }, ownerAdmin.name)
      const userEmail = matchedUser?.email || (sale.seller_name?.includes('@') ? sale.seller_name : '')

      const totalAmount = salesService.saleTotal(sale)
      const pNum = sale.id ? String(sale.id).slice(-4).toUpperCase() : '0000'
      const clientName = sale.client_name || sale.client?.name || 'Cliente Mostrador'

      // First product thumbnail if available
      const firstItemId = sale.items?.[0]?.product_id
      const firstProduct = firstItemId ? productMap[firstItemId] : null

      const itemsSummary = (sale.items || [])
        .map((it) => `${it.quantity}x ${productMap[it.product_id]?.name || 'Producto'}`)
        .join(', ')

      list.push({
        id: `sale-${sale.id}`,
        rawId: sale.id,
        category: 'VENTA',
        actionLabel: 'Venta Registrada',
        description: `Venta #${pNum} a ${clientName}`,
        details: itemsSummary || 'Detalle comercial de pedido',
        amount: totalAmount,
        currency: 'S/',
        product: firstProduct,
        reference: sale.id ? `#${String(sale.id).slice(-6).toUpperCase()}` : '#VENTA',
        impactType: 'money_positive',
        createdAt: sale.created_at || new Date().toISOString(),
        status: sale.status || 'pagado',
        user: {
          id: matchedUser?.id || sale.user_id,
          name: userName,
          email: userEmail,
          role: userRole,
          initials: (userName || 'EM').slice(0, 2).toUpperCase()
        },
        raw: sale
      })
    })

    // 2. Process Inventory Movements
    movements.forEach((mov) => {
      const isSaleMovement = mov.reason?.toLowerCase().includes('venta')
      const isAiMovement = mov.reference?.toLowerCase().includes('asistente')
      const prod = productMap[mov.product_id]
      const prodName = prod?.name || `SKU #${String(mov.product_id).slice(-4)}`

      let matchedUser = null
      if (isAiMovement) {
        matchedUser = {
          name: 'Asistente IA',
          email: 'asistente@erp.com',
          role: 'bot',
          initials: 'IA',
          isAi: true
        }
      } else if (isSaleMovement && mov.reference) {
        const refClean = mov.reference.replace('#', '').trim()
        const sale = sales.find((s) => s.id && String(s.id).toLowerCase().includes(refClean.toLowerCase()))
        if (sale) {
          matchedUser = collaborators.find(
            (u) => (sale.user_id && String(u.id) === String(sale.user_id)) ||
                   (u.email && (sale.seller_name?.toLowerCase() === u.email.toLowerCase() || sale.notes?.toLowerCase().includes(u.email.toLowerCase()))) ||
                   (u.full_name && sale.seller_name?.toLowerCase() === u.full_name.toLowerCase())
          )
          if (!matchedUser && sale.user_id && currentAuthUser && String(currentAuthUser.id) === String(sale.user_id)) {
            matchedUser = currentAuthUser
          }
          if (!matchedUser && sale.seller_name) {
            const isOwnerEmail = ownerAdmin.email && sale.seller_name.toLowerCase() === ownerAdmin.email.toLowerCase()
            matchedUser = isOwnerEmail ? ownerAdmin : {
              full_name: sale.seller_name,
              email: sale.seller_name.includes('@') ? sale.seller_name : '',
              role: 'empleado',
            }
          }
        }
      }

      if (!matchedUser && !isAiMovement && mov.reference) {
        const refClean = mov.reference.replace('#', '').trim().toLowerCase()
        const purchase = purchases.find((p) => p.id && String(p.id).toLowerCase().includes(refClean))
        if (purchase?.user_id) {
          matchedUser = collaborators.find((u) => String(u.id) === String(purchase.user_id))
          if (!matchedUser && currentAuthUser && String(currentAuthUser.id) === String(purchase.user_id)) {
            matchedUser = currentAuthUser
          }
        }
      }

      if (!matchedUser && mov.user_id) {
        matchedUser = collaborators.find((u) => String(u.id) === String(mov.user_id))
        if (!matchedUser && currentAuthUser && String(currentAuthUser.id) === String(mov.user_id)) {
          matchedUser = currentAuthUser
        }
      }

      if (!matchedUser && !isAiMovement) {
        matchedUser = ownerAdmin
      }

      const isEntry = mov.type === 'entrada'
      const cleanRef = mov.reference ? (mov.reference.startsWith('#') ? mov.reference : `#${mov.reference}`) : null

      list.push({
        id: `mov-${mov.id}`,
        rawId: mov.id,
        category: isEntry ? 'ENTRADA' : 'SALIDA',
        actionLabel: isEntry ? 'Ingreso Stock' : 'Salida Stock',
        description: `${isEntry ? '+' : '-'}${mov.quantity} ud(s). de ${prodName}`,
        details: `Motivo: ${mov.reason || 'Movimiento de almacén'}${cleanRef ? ` · Ref: ${cleanRef}` : ''}`,
        quantity: mov.quantity,
        isEntry,
        product: prod,
        reference: cleanRef || `#${String(mov.id).slice(-6).toUpperCase()}`,
        impactType: isEntry ? 'stock_positive' : 'stock_negative',
        createdAt: mov.created_at || new Date().toISOString(),
        status: 'completado',
        user: (() => {
          const isAi = Boolean(matchedUser?.isAi || matchedUser?.role === 'bot')
          const resolvedRole = isAi ? 'bot' : (matchedUser?.role || 'admin')
          const displayName = isAi ? 'Asistente IA' : getDisplayUserName(matchedUser, ownerAdmin.name)
          return {
            id: matchedUser?.id || mov.user_id || null,
            name: displayName,
            email: matchedUser?.email || '',
            role: resolvedRole,
            initials: getInitials(displayName, isAi),
            isAi
          }
        })(),
        raw: mov
      })
    })

    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  }, [sales, movements, purchases, collaborators, productMap, currentAuthUser, ownerAdmin])

  // KPI Calculations (empleados separados del Administrador/Dueño)
  const stats = useMemo(() => {
    const employeeActivities = unifiedActivities.filter((a) => !a.user.isAi && a.user.role !== 'admin')
    const employeeSales = employeeActivities.filter((a) => a.category === 'VENTA')
    const totalSalesAmount = employeeSales.reduce((acc, s) => acc + (s.amount || 0), 0)
    const employeeMovements = employeeActivities.filter((a) => a.category === 'ENTRADA' || a.category === 'SALIDA')
    const employeeDispatches = employeeActivities.filter((a) => a.category === 'SALIDA')
    const employeeEntries = employeeActivities.filter((a) => a.category === 'ENTRADA')

    // Find most active employee (solo entre empleados/vendedores, no el dueño/admin)
    const activityCountByUser = {}
    employeeActivities.forEach((a) => {
      const key = a.user.id || a.user.email || a.user.name
      if (!activityCountByUser[key]) {
        activityCountByUser[key] = { name: a.user.name, count: 0 }
      }
      activityCountByUser[key].count += 1
    })

    let topEmployeeName = 'Sin empleados activos'
    let topEmployeeCount = 0
    Object.values(activityCountByUser).forEach((entry) => {
      if (entry.count > topEmployeeCount) {
        topEmployeeCount = entry.count
        topEmployeeName = entry.name
      }
    })

    const latest = unifiedActivities[0]

    return {
      totalActions: unifiedActivities.length,
      totalSalesAmount,
      salesCount: employeeSales.length,
      movementsCount: employeeMovements.length,
      dispatchesCount: employeeDispatches.length,
      entriesCount: employeeEntries.length,
      topEmployee: { name: topEmployeeName, count: topEmployeeCount },
      latestAction: latest
    }
  }, [unifiedActivities])

  // Donut Chart Distribution
  const donutData = useMemo(() => {
    const total = unifiedActivities.length || 1
    const salesCount = unifiedActivities.filter((a) => a.category === 'VENTA').length
    const departuresCount = unifiedActivities.filter((a) => a.category === 'SALIDA').length
    const entriesCount = unifiedActivities.filter((a) => a.category === 'ENTRADA').length

    const pctSales = Math.round((salesCount / total) * 100)
    const pctDepartures = Math.round((departuresCount / total) * 100)
    const pctEntries = Math.max(0, 100 - pctSales - pctDepartures)

    const C = 2 * Math.PI * 40 // ~251.32
    const salesStroke = (pctSales / 100) * C
    const depStroke = (pctDepartures / 100) * C
    const entStroke = (pctEntries / 100) * C

    return {
      salesCount,
      departuresCount,
      entriesCount,
      pctSales,
      pctDepartures,
      pctEntries,
      C,
      salesStroke,
      depStroke,
      entStroke
    }
  }, [unifiedActivities])

  /* ─── Monthly Activity Chart (Area Spline Chart) ─── */
  const monthlyChartData = useMemo(() => {
    const months = ['Ago', 'Set', 'Oct', 'Nov', 'Dic', 'Ene']
    const totals = [0, 0, 0, 0, 0, 0]

    unifiedActivities.forEach((act) => {
      if (act.createdAt) {
        const d = new Date(act.createdAt)
        const mIdx = d.getMonth()
        const mappedIdx = (mIdx + 6) % 6
        if (mappedIdx >= 0 && mappedIdx < totals.length) {
          totals[mappedIdx] += 1
        }
      }
    })

    return months.map((m, i) => ({ month: m, amount: totals[i] }))
  }, [unifiedActivities])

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

  // Collaborator Ranking Leaderboard (Top 3 empleados/vendedores; excluye al dueño/admin y al bot IA)
  const leaderboard = useMemo(() => {
    const map = {}
    unifiedActivities
      .filter((a) => !a.user.isAi && a.user.role !== 'admin')
      .forEach((a) => {
        const key = a.user.id || a.user.email || a.user.name
        if (!map[key]) {
          map[key] = {
            user: a.user,
            totalOps: 0,
            salesAmount: 0,
            salesCount: 0,
            stockOps: 0
          }
        }
        map[key].totalOps += 1
        if (a.category === 'VENTA') {
          map[key].salesAmount += a.amount || 0
          map[key].salesCount += 1
        } else {
          map[key].stockOps += 1
        }
      })

    return Object.values(map)
      .sort((a, b) => b.totalOps - a.totalOps)
      .slice(0, 3)
  }, [unifiedActivities])

  // Filtered Activities
  const filteredActivities = useMemo(() => {
    return unifiedActivities.filter((item) => {
      // 1. User Filter
      if (selectedUser !== 'ALL') {
        const u = item.user
        const matchesUser =
          (u.email && u.email.toLowerCase() === selectedUser.toLowerCase()) ||
          (u.name && u.name.toLowerCase() === selectedUser.toLowerCase()) ||
          (u.id && String(u.id) === String(selectedUser))
        if (!matchesUser) return false
      }

      // 2. Action Category Filter
      if (actionFilter !== 'ALL') {
        if (item.category !== actionFilter) return false
      }

      // 3. Period Filter
      if (periodPreset !== 'ALL') {
        const itemDate = new Date(item.createdAt)
        const now = new Date()
        if (periodPreset === 'TODAY') {
          if (itemDate.toDateString() !== now.toDateString()) return false
        } else if (periodPreset === '7DAYS') {
          const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
          if (itemDate < sevenDaysAgo) return false
        } else if (periodPreset === 'MONTH') {
          if (itemDate.getMonth() !== now.getMonth() || itemDate.getFullYear() !== now.getFullYear()) return false
        }
      }

      // 4. Text Search
      if (search.trim()) {
        const q = search.toLowerCase()
        const matchText =
          item.description.toLowerCase().includes(q) ||
          item.details.toLowerCase().includes(q) ||
          item.user.name.toLowerCase().includes(q) ||
          item.user.email.toLowerCase().includes(q) ||
          item.actionLabel.toLowerCase().includes(q) ||
          (item.reference && item.reference.toLowerCase().includes(q))
        if (!matchText) return false
      }

      return true
    })
  }, [unifiedActivities, selectedUser, actionFilter, periodPreset, search])

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / pageSize))
  const paginatedActivities = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredActivities.slice(start, start + pageSize)
  }, [filteredActivities, currentPage, pageSize])

  // Copy reference with feedback
  const handleCopyRef = (ref, e) => {
    e?.stopPropagation()
    if (!ref) return
    navigator.clipboard?.writeText(ref.replace('#', ''))
    setCopiedRef(ref)
    setTimeout(() => setCopiedRef(null), 2000)
  }

  // Reset filters
  const handleResetFilters = () => {
    setSelectedUser('ALL')
    setActionFilter('ALL')
    setPeriodPreset('ALL')
    setSearch('')
    setCurrentPage(1)
  }

  const hasActiveFilters = selectedUser !== 'ALL' || actionFilter !== 'ALL' || periodPreset !== 'ALL' || search.trim() !== ''

  // Export to Excel / CSV
  const handleExportExcel = () => {
    const headers = ['Fecha', 'Hora', 'Colaborador', 'Correo', 'Rol', 'Accion', 'Detalle', 'Impacto', 'Estado']
    const rows = filteredActivities.map((act) => {
      const { date, time } = formatExactDate(act.createdAt)
      const impact = act.amount ? `S/ ${act.amount.toFixed(2)}` : act.quantity ? `${act.isEntry ? '+' : '-'}${act.quantity} uds` : '—'
      return [
        `"${date}"`,
        `"${time}"`,
        `"${act.user.name}"`,
        `"${act.user.email}"`,
        `"${act.user.role}"`,
        `"${act.actionLabel}"`,
        `"${act.description} - ${act.details}"`,
        `"${impact}"`,
        `"${act.status}"`
      ].join(',')
    })

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `auditoria_empleados_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <AppLayout title="Control de Movimientos de Empleados">
      <div className="space-y-6 max-w-[1440px] mx-auto pb-16 animate-fade-in">

        {/* ═════════════════════════════════════════════════════════
            0. BREADCRUMB & HEADER ROW (SENIOR ENTERPRISE ARCHITECTURE)
           ═════════════════════════════════════════════════════════ */}
        <div className="space-y-3">
          {/* Breadcrumb */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
            <Home size={12} className="text-slate-400" />
            <span>/</span>
            <span>MÓDULO DE ADMINISTRACIÓN</span>
            <span>/</span>
            <span>AUDITORÍA DE PERSONAL</span>
            <span>/</span>
            <span className="text-[#1B4FD8] dark:text-blue-400">MOVIMIENTOS & ACTIVIDAD DE EMPLEADOS</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-[26px] font-black text-slate-900 dark:text-white tracking-tight">
                  Control & Movimientos de Empleados
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/40">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1B4FD8] animate-pulse" />
                  {unifiedActivities.length} OPERACIONES AUDITADAS
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                Monitorea en tiempo real cada venta, cobro y movimiento de stock que realizan tus colaboradores.
              </p>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
              {/* Toggle Metrics */}
              <button
                onClick={() => setShowMetrics((v) => !v)}
                className="px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer shadow-xs"
                title="Mostrar u ocultar analítica"
              >
                <TrendingUp size={15} className="text-slate-400 dark:text-zinc-400" />
                <span>{showMetrics ? 'Ocultar' : 'Ver KPIs'}</span>
              </button>

              {/* Refresh Button */}
              <button
                onClick={loadAll}
                className="p-2 sm:p-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shadow-xs"
                title="Actualizar registro de auditoría"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>

              {/* Export Excel Button */}
              <button
                onClick={handleExportExcel}
                className="px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer shadow-xs"
                title="Descargar reporte en Excel / CSV"
              >
                <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Exportar Excel</span>
                <span className="sm:hidden">Excel</span>
              </button>

              {/* Primary Action Button */}
              <button
                onClick={() => navigate('/usuarios')}
                className="px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl bg-[#1B4FD8] hover:bg-[#163FBF] active:scale-95 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 sm:gap-2 shadow-md shadow-blue-500/25 transition-all cursor-pointer"
                title="Gestionar usuarios y roles"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span className="hidden sm:inline">Nuevo Colaborador</span>
                <span className="sm:hidden">Nuevo</span>
              </button>
            </div>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            1. 4 TELEMETRY CARDS (SENIOR ENTERPRISE EXACT STANDARD)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 animate-fade-in">

            {/* KPI 1: Ventas por Empleados */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <ShoppingCart size={13} className="text-[#1B4FD8] shrink-0" />
                    <span className="truncate">VENTAS EMP.</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#1B4FD8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40 shrink-0 whitespace-nowrap">
                    <span className="hidden sm:inline">INGRESOS COMERCIALES</span>
                    <span className="sm:hidden">VENTAS</span>
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : formatMoney(stats.totalSalesAmount)}
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="flex items-center gap-1 text-[#1B4FD8] dark:text-blue-400 font-semibold truncate">
                    <CheckCircle2 size={11} className="shrink-0" /> {stats.salesCount} ventas
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Auditoría comercial</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 w-full" />
                </div>
              </div>
            </div>

            {/* KPI 2: Movimientos de Stock */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <Package size={13} className="text-purple-600 shrink-0" />
                    <span className="truncate">MOVIMIENTOS</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-200/60 dark:border-purple-900/40 shrink-0 whitespace-nowrap">
                    KARDEX
                  </span>
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono text-purple-600 dark:text-purple-400 tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : stats.movementsCount}
                  <span className="text-[10px] sm:text-xs font-sans font-normal text-slate-400 ml-1">ops.</span>
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-purple-600 dark:text-purple-400 font-semibold truncate">
                    {stats.dispatchesCount} sal. · {stats.entriesCount} ing.
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Kardex almacén</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 w-full" />
                </div>
              </div>
            </div>

            {/* KPI 3: Colaborador Líder */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <UserCheck size={13} className="text-emerald-600 shrink-0" />
                    <span className="truncate">LÍDER</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-900/40 shrink-0 whitespace-nowrap">
                    #1
                  </span>
                </div>
                <div className="text-sm sm:text-xl font-bold font-sans text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : (stats.topEmployee.name || 'Sin registros')}
                </div>
              </div>

              <div>
                <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                    <Award size={11} className="shrink-0" /> {stats.topEmployee.count} ops.
                  </span>
                  <span className="font-mono text-slate-400 shrink-0 hidden sm:inline">Mayor volumen</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 w-full" />
                </div>
              </div>
            </div>

            {/* KPI 4: Última Actividad */}
            <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-4 shadow-2xs hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1 text-xs mb-1">
                  <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] flex items-center gap-1 min-w-0 flex-1 truncate">
                    <Clock size={13} className="text-amber-500 shrink-0" />
                    <span className="truncate">ÚLTIMA ACT.</span>
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/60 dark:border-amber-900/40 shrink-0 whitespace-nowrap">
                    EN VIVO
                  </span>
                </div>
                <div className="text-sm sm:text-lg font-bold font-sans text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1 truncate">
                  {loading ? '…' : (stats.latestAction ? stats.latestAction.user.name : 'Al día')}
                </div>
              </div>

              <div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="text-amber-600 dark:text-amber-400 font-semibold truncate max-w-[160px]">
                    {stats.latestAction ? formatRelativeTime(stats.latestAction.createdAt) : 'Sin eventos hoy'} · {stats.latestAction?.actionLabel || 'En espera'}
                  </span>
                  <span className="font-mono text-slate-400 shrink-0">Auditoría activa</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1.5">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 w-full" />
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (AREA CHART, DONUT, ACCIONES RÁPIDAS)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-in">

            {/* Card 1: Flujo de Actividad & Trazabilidad (Area Chart Spline) */}
            <div className="lg:col-span-6 xl:col-span-5 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2">
                  <BarChart2 size={16} className="text-[#1B4FD8] shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                    Flujo de Actividad & Trazabilidad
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
                  <span>Pico: {Math.max(...monthlyChartData.map((d) => d.amount), 0)} operaciones</span>
                  <span className="text-emerald-500 font-extrabold">↑</span>
                </div>

                <svg
                  viewBox={`0 0 ${chartSVG.width} ${chartSVG.height}`}
                  className="w-full h-auto overflow-visible"
                >
                  <defs>
                    <linearGradient id="areaGradientEmp" x1="0" y1="0" x2="0" y2="1">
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

                  <path d={chartSVG.areaD} fill="url(#areaGradientEmp)" />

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
                  Volumen medio: <strong className="text-slate-700 dark:text-zinc-200 font-mono">{(unifiedActivities.length / (monthlyChartData.length || 1)).toFixed(1)} op / mes</strong>
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Trazabilidad activa
                </span>
              </div>
            </div>

            {/* Card 2: Distribución de Operaciones (Donut Chart SVG) */}
            <div className="lg:col-span-6 xl:col-span-4 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-4 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <PieChart size={16} className="text-[#5550F2] shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                    Distribución de Operaciones
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {unifiedActivities.length} eventos auditados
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
                    {/* Ventas (Indigo/Blue) */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#1B4FD8"
                      strokeWidth="11"
                      strokeDasharray={`${donutData.salesStroke} ${donutData.C}`}
                      strokeDashoffset="0"
                      strokeLinecap="round"
                    />
                    {/* Salidas (Rose) */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#F43F5E"
                      strokeWidth="11"
                      strokeDasharray={`${donutData.depStroke} ${donutData.C}`}
                      strokeDashoffset={-donutData.salesStroke}
                      strokeLinecap="round"
                    />
                    {/* Entradas (Emerald) */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#10B981"
                      strokeWidth="11"
                      strokeDasharray={`${donutData.entStroke} ${donutData.C}`}
                      strokeDashoffset={-(donutData.salesStroke + donutData.depStroke)}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-black font-mono text-slate-900 dark:text-white leading-none">
                      {unifiedActivities.length}
                    </span>
                    <span className="text-[10px] font-bold text-[#1B4FD8] dark:text-blue-400 uppercase tracking-wider mt-0.5">
                      EVENTOS
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-zinc-800 text-[11px]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#1B4FD8] shrink-0" />
                    <span className="text-slate-600 dark:text-zinc-300 font-medium">Ventas comerciales</span>
                  </div>
                  <span className="font-mono font-bold text-slate-800 dark:text-white">
                    {donutData.salesCount} ops ({donutData.pctSales}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span className="text-slate-600 dark:text-zinc-300 font-medium">Salidas / Despachos</span>
                  </div>
                  <span className="font-mono font-bold text-slate-800 dark:text-white">
                    {donutData.departuresCount} ops ({donutData.pctDepartures}%)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-slate-600 dark:text-zinc-300 font-medium">Ingresos a bodega</span>
                  </div>
                  <span className="font-mono font-bold text-slate-800 dark:text-white">
                    {donutData.entriesCount} ops ({donutData.pctEntries}%)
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
                  Accesos directos de auditoría y gestión de personal.
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => navigate('/usuarios')}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-[#1B4FD8] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Users size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Nuevo Usuario</p>
                    <p className="text-[10px] text-slate-400">Gestión de roles</p>
                  </button>

                  <button
                    onClick={() => navigate('/movimientos/nuevo')}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-purple-50 dark:bg-purple-900/40 text-purple-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Package size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Ajuste Kardex</p>
                    <p className="text-[10px] text-slate-400">Entrada / Salida</p>
                  </button>

                  <button
                    onClick={handleExportExcel}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <FileSpreadsheet size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Exportar CSV</p>
                    <p className="text-[10px] text-slate-400">Descargar datos</p>
                  </button>

                  <button
                    onClick={() => navigate('/productos')}
                    className="p-2.5 rounded-xl border border-slate-200/80 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 text-left transition-all group cursor-pointer"
                  >
                    <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-900/40 text-amber-600 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                      <Boxes size={14} />
                    </div>
                    <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">Ver Catálogo</p>
                    <p className="text-[10px] text-slate-400">Todos los SKUs</p>
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>Auditoría de personal</span>
                <span className="font-mono font-bold text-slate-500 dark:text-zinc-400">ERP v2.4</span>
              </div>
            </div>

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            3. TOOLBAR DE BÚSQUEDA Y FILTROS AVANZADOS
           ═════════════════════════════════════════════════════════ */}
        <div className="bg-white dark:bg-[#141417] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            
            {/* Buscador de texto con botón limpiar */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por cliente, comprobante, producto o colaborador..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1) }}
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-9 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1B4FD8] transition-all font-medium"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Selector de Colaborador */}
            <div className="w-full sm:w-[240px] shrink-0">
              <CustomSelect
                compact
                icon={Users}
                value={selectedUser}
                onChange={(e) => { setSelectedUser(e.target.value); setCurrentPage(1) }}
                options={[
                  { value: 'ALL', label: 'Todos los colaboradores' },
                  ...collaborators.map((c) => {
                    const displayName = getDisplayUserName(c)
                    return {
                      value: c.email || displayName,
                      label: `${displayName} (${getRoleLabel(c.role)})`
                    }
                  })
                ]}
              />
            </div>

            {/* Selector de Período */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl shrink-0">
              {[
                { id: 'ALL', label: 'Todo' },
                { id: 'TODAY', label: 'Hoy' },
                { id: '7DAYS', label: '7 días' },
                { id: 'MONTH', label: 'Este Mes' }
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setPeriodPreset(p.id); setCurrentPage(1) }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    periodPreset === p.id
                      ? 'bg-white dark:bg-[#1B4FD8] text-[#1B4FD8] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Selector de Modo de Vista (Tabla vs Cuadrícula) */}
            <div className="flex items-center bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-zinc-700 text-[#1B4FD8] dark:text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
                title="Vista en tabla"
              >
                <List size={16} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-zinc-700 text-[#1B4FD8] dark:text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
                title="Vista en tarjetas ejecutivas"
              >
                <LayoutGrid size={16} />
              </button>
            </div>

          </div>

          {/* Pastillas de filtro de tipo de acción + Reset */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pt-2 border-t border-slate-100 dark:border-zinc-800/80">
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1 mr-1">
                <Filter size={12} /> Filtrar Acción:
              </span>
              {[
                { id: 'ALL', label: `Todas (${unifiedActivities.length})` },
                { id: 'VENTA', label: `🛒 Solo Ventas (${unifiedActivities.filter(a => a.category === 'VENTA').length})` },
                { id: 'SALIDA', label: `📤 Salidas de Stock (${unifiedActivities.filter(a => a.category === 'SALIDA').length})` },
                { id: 'ENTRADA', label: `📥 Entradas de Stock (${unifiedActivities.filter(a => a.category === 'ENTRADA').length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => { setActionFilter(tab.id); setCurrentPage(1) }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    actionFilter === tab.id
                      ? 'bg-[#1B4FD8] text-white shadow-xs font-bold'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                onClick={handleResetFilters}
                className="text-xs font-bold text-[#1B4FD8] dark:text-blue-400 hover:underline shrink-0 cursor-pointer ml-auto"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            4. VISTA CENTRAL (TABLA O TARJETAS EJECUTIVAS)
           ═════════════════════════════════════════════════════════ */}
        {paginatedActivities.length === 0 ? (
          <div className="py-16 text-center bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
            <EmptyState
              icon={Activity}
              title="No se encontraron movimientos registrados"
              description="Ningún colaborador ha realizado acciones que coincidan con los filtros seleccionados."
            />
          </div>
        ) : viewMode === 'table' ? (
          /* ─── 4A. TABLA EJECUTIVA CON MINIATURAS DELIMITADAS ─── */
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/40 text-[11px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4 w-[170px]">Fecha & Hora</th>
                    <th className="py-3.5 px-4 w-[240px]">Colaborador / Empleado</th>
                    <th className="py-3.5 px-4 w-[160px]">Acción Realizada</th>
                    <th className="py-3.5 px-4">Detalle de la Operación</th>
                    <th className="py-3.5 px-4 text-right w-[150px]">Impacto / Monto</th>
                    <th className="py-3.5 px-4 text-center w-[120px]">Estado</th>
                    <th className="py-3.5 px-4 text-center w-[70px]">Ver</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                  {paginatedActivities.map((act) => {
                    const { date, time } = formatExactDate(act.createdAt)
                    const rel = formatRelativeTime(act.createdAt)
                    const prod = act.product

                    return (
                      <tr
                        key={act.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors group cursor-pointer"
                        onClick={() => setDetailItem(act)}
                      >
                        {/* 1. Fecha & Hora con tiempo relativo */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="font-extrabold text-slate-900 dark:text-white text-xs">
                              {date}
                            </span>
                            <span className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 font-mono">
                              <Clock size={11} /> {time}
                            </span>
                            <span className="text-[10px] text-[#1B4FD8] dark:text-blue-400 font-bold mt-0.5">
                              {rel}
                            </span>
                          </div>
                        </td>

                        {/* 2. Colaborador / Empleado con avatar e iniciales */}
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            {act.user.isAi ? (
                              <div className="w-9 h-9 rounded-full overflow-hidden border border-emerald-300 dark:border-emerald-700 shadow-sm shrink-0 bg-slate-100">
                                <img src="/assistant-avatar.jpg" alt="Asistente IA" className="w-full h-full object-cover object-top" />
                              </div>
                            ) : (
                              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-black shadow-sm bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
                                {act.user.initials}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-extrabold text-slate-900 dark:text-white truncate text-xs sm:text-[13px]">
                                {act.user.name}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate font-mono">
                                {act.user.email}
                              </p>
                              <span className={`inline-block mt-0.5 text-[9.5px] font-black px-2 py-0.5 rounded-md ${
                                act.user.isAi
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800'
                                  : act.user.role === 'admin'
                                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800'
                                  : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200/60 dark:border-purple-800'
                              }`}>
                                {getRoleLabel(act.user.role, act.user.isAi)}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Acción Realizada */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          {act.category === 'VENTA' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-blue-50 dark:bg-blue-950/40 text-[#1B4FD8] dark:text-blue-300 border border-blue-200 dark:border-blue-800 shadow-xs">
                              <ShoppingCart size={13} />
                              <span>Venta Realizada</span>
                            </span>
                          ) : act.category === 'SALIDA' ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shadow-xs">
                              <ArrowUpRight size={13} />
                              <span>Salida Stock</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shadow-xs">
                              <ArrowDownLeft size={13} />
                              <span>Ingreso Stock</span>
                            </span>
                          )}
                        </td>

                        {/* 4. Detalle de la Operación + Miniatura Delimitada */}
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            {/* Fotografía protegida contra desbordamientos */}
                            <div className="w-11 h-11 min-w-[44px] min-h-[44px] max-w-[44px] max-h-[44px] rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                              {prod?.image_url ? (
                                <img
                                  src={prod.image_url}
                                  alt={prod.name}
                                  className="w-full h-full max-w-full max-h-full object-contain"
                                  onError={(e) => { e.currentTarget.style.display = 'none' }}
                                />
                              ) : (
                                <Package size={18} className="text-slate-400" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-[13px] leading-snug truncate">
                                {act.description}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium truncate max-w-[280px]">
                                  {act.details}
                                </span>
                                {act.reference && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleCopyRef(act.reference, e)}
                                    className="font-mono text-[10.5px] bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 text-slate-600 dark:text-zinc-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-zinc-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                                    title="Copiar referencia"
                                  >
                                    <span>{act.reference}</span>
                                    {copiedRef === act.reference ? (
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

                        {/* 5. Impacto / Monto */}
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          {act.amount ? (
                            <span className="font-mono font-black text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
                              +{formatMoney(act.amount)}
                            </span>
                          ) : act.quantity ? (
                            <span className={`font-mono font-black text-xs sm:text-sm ${
                              act.isEntry ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}>
                              {act.isEntry ? `+${act.quantity}` : `-${act.quantity}`} uds.
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* 6. Estado */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                            <CheckCircle2 size={11} /> COMPLETADO
                          </span>
                        </td>

                        {/* 7. Ver Detalle Button */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDetailItem(act) }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#1B4FD8] hover:bg-blue-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Ver detalles de la auditoría"
                          >
                            <Eye size={16} />
                          </button>
                        </td>

                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List View (Visible only on mobile/tablet) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-zinc-800">
              {paginatedActivities.map((act) => {
                const { date, time } = formatExactDate(act.createdAt)
                const rel = formatRelativeTime(act.createdAt)
                const prod = act.product

                return (
                  <div
                    key={act.id}
                    onClick={() => setDetailItem(act)}
                    className="p-3.5 hover:bg-slate-50 dark:hover:bg-zinc-800/40 active:bg-slate-100 transition-colors cursor-pointer space-y-2.5"
                  >
                    {/* Top Row: Collaborator, Role Badge & Timestamp */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {act.user.isAi ? (
                          <div className="w-8 h-8 rounded-full overflow-hidden border border-emerald-300 dark:border-emerald-700 shadow-2xs shrink-0 bg-slate-100">
                            <img src="/assistant-avatar.jpg" alt="Asistente IA" className="w-full h-full object-cover object-top" />
                          </div>
                        ) : (
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-black shadow-2xs bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
                            {act.user.initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white truncate text-xs">
                            {act.user.name}
                          </p>
                          <span className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded ${
                            act.user.isAi
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : act.user.role === 'admin'
                              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                              : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300'
                          }`}>
                            {getRoleLabel(act.user.role, act.user.isAi)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold text-[#1B4FD8] dark:text-blue-400 block">
                          {rel}
                        </span>
                        <span className="text-[9.5px] text-slate-400 font-mono">
                          {time}
                        </span>
                      </div>
                    </div>

                    {/* Middle Row: Product info and badge */}
                    <div className="flex items-start gap-2.5 bg-slate-50/80 dark:bg-zinc-800/40 rounded-xl p-2 border border-slate-100 dark:border-zinc-800">
                      <div className="w-10 h-10 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-2xs overflow-hidden">
                        {prod?.image_url ? (
                          <img
                            src={prod.image_url}
                            alt={prod.name}
                            className="w-full h-full object-contain"
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                          />
                        ) : (
                          <Package size={16} className="text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          {act.category === 'VENTA' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/40 text-[#1B4FD8] dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              <ShoppingCart size={11} /> Venta
                            </span>
                          ) : act.category === 'SALIDA' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              <ArrowUpRight size={11} /> Salida
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <ArrowDownLeft size={11} /> Ingreso
                            </span>
                          )}
                          {act.reference && (
                            <span className="font-mono text-[9.5px] bg-white dark:bg-zinc-800 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200 dark:border-zinc-700">
                              {act.reference}
                            </span>
                          )}
                        </div>
                        <p className="font-bold text-slate-900 dark:text-white text-xs truncate">
                          {act.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {act.details}
                        </p>
                      </div>
                    </div>

                    {/* Bottom Row: Impact / Amount & Audit Pill */}
                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] uppercase font-bold text-slate-400">Impacto:</span>
                        <span className={`font-black font-mono text-xs ${
                          act.category === 'VENTA'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : act.category === 'SALIDA'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#1B4FD8] dark:text-blue-400'
                        }`}>
                          {act.amount != null ? `+${formatMoney(act.amount)}` : act.quantity != null ? `${act.isEntry ? '+' : '-'}${act.quantity} uds.` : '—'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle size={12} /> Auditado
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          /* ─── 4B. VISTA EN TARJETAS EJECUTIVAS (GRID) ─── */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginatedActivities.map((act) => {
              const { date, time } = formatExactDate(act.createdAt)
              const rel = formatRelativeTime(act.createdAt)
              const prod = act.product

              return (
                <div
                  key={act.id}
                  onClick={() => setDetailItem(act)}
                  className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-xs hover:shadow-card hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between cursor-pointer group"
                >
                  <div>
                    {/* Top: Header de acción + tiempo */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      {act.category === 'VENTA' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-blue-50 dark:bg-blue-950/40 text-[#1B4FD8] dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          <ShoppingCart size={13} /> Venta
                        </span>
                      ) : act.category === 'SALIDA' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          <ArrowUpRight size={13} /> Salida Stock
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <ArrowDownLeft size={13} /> Ingreso Stock
                        </span>
                      )}

                      <span className="text-[11px] font-bold text-slate-400 font-mono">
                        {rel}
                      </span>
                    </div>

                    {/* Producto o Descripción */}
                    <div className="flex items-start gap-3 my-3">
                      <div className="w-12 h-12 min-w-[48px] min-h-[48px] max-w-[48px] max-h-[48px] rounded-2xl bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                        {prod?.image_url ? (
                          <img
                            src={prod.image_url}
                            alt={prod.name}
                            className="w-full h-full max-w-full max-h-full object-contain"
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                          />
                        ) : (
                          <Package size={22} className="text-slate-400" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <h4 className="font-black text-slate-900 dark:text-white text-sm leading-tight truncate">
                          {act.description}
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                          {act.details}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom: Colaborador e Impacto */}
                  <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-black bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
                        {act.user.initials}
                      </div>
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-200 truncate max-w-[100px]">
                        {act.user.name}
                      </span>
                    </div>

                    <div className="text-right">
                      {act.amount ? (
                        <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
                          +{formatMoney(act.amount)}
                        </span>
                      ) : act.quantity ? (
                        <span className={`font-mono font-black text-sm ${act.isEntry ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {act.isEntry ? `+${act.quantity}` : `-${act.quantity}`} uds.
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            5. PAGINACIÓN INTELIGENTE
           ═════════════════════════════════════════════════════════ */}
        {filteredActivities.length > 0 && (
          <div className="bg-white dark:bg-[#141417] p-4 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
            <div>
              Mostrando <strong className="text-slate-800 dark:text-white">{Math.min(filteredActivities.length, (currentPage - 1) * pageSize + 1)}</strong> a <strong className="text-slate-800 dark:text-white">{Math.min(filteredActivities.length, currentPage * pageSize)}</strong> de <strong className="text-slate-800 dark:text-white">{filteredActivities.length}</strong> operaciones registradas
            </div>

            <div className="flex items-center gap-2 self-center sm:self-auto">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs transition-colors cursor-pointer"
              >
                Anterior
              </button>

              <span className="px-2 font-mono font-bold text-slate-900 dark:text-white">
                {currentPage} / {totalPages}
              </span>

              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs transition-colors cursor-pointer"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ═════════════════════════════════════════════════════════
          MODAL DETALLE DE AUDITORÍA
         ═════════════════════════════════════════════════════════ */}
      {detailItem && (
        <Modal
          isOpen={Boolean(detailItem)}
          onClose={() => setDetailItem(null)}
          title="Ficha Detallada de Auditoría"
        >
          <div className="space-y-4">
            {/* Header: Tipo y Estado */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700">
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-white shadow-xs ${
                  detailItem.category === 'VENTA'
                    ? 'bg-indigo-600'
                    : detailItem.isEntry
                    ? 'bg-emerald-600'
                    : 'bg-rose-600'
                }`}>
                  {detailItem.category === 'VENTA' ? (
                    <ShoppingCart size={18} />
                  ) : detailItem.isEntry ? (
                    <ArrowDownLeft size={18} />
                  ) : (
                    <ArrowUpRight size={18} />
                  )}
                </div>
                <div>
                  <h4 className="font-black text-sm text-slate-900 dark:text-white">
                    {detailItem.actionLabel}
                  </h4>
                  <p className="text-[11px] text-slate-400 font-mono">
                    ID: {detailItem.rawId || detailItem.id}
                  </p>
                </div>
              </div>

              <span className="text-xs font-black text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                Auditado
              </span>
            </div>

            {/* Colaborador */}
            <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-zinc-700 space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Responsable del Registro
              </span>
              <div className="flex items-center gap-3">
                {detailItem.user.isAi ? (
                  <div className="w-10 h-10 rounded-full overflow-hidden border border-emerald-300 dark:border-emerald-700 shadow-sm shrink-0 bg-slate-100">
                    <img src="/assistant-avatar.jpg" alt="Asistente IA" className="w-full h-full object-cover object-top" />
                  </div>
                ) : (
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-black bg-gradient-to-tr ${getAvatarGradient(detailItem.user.name)} shrink-0`}>
                    {detailItem.user.initials}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-black text-slate-900 dark:text-white text-sm">
                    {detailItem.user.name}
                  </p>
                  <p className="text-xs text-slate-400 font-mono">
                    {detailItem.user.email}
                  </p>
                  <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                    Rol: {getRoleLabel(detailItem.user.role, detailItem.user.isAi)}
                  </p>
                </div>
              </div>
            </div>

            {/* Detalles Operativos */}
            <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-zinc-700 space-y-2 text-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Resumen Operativo
              </span>

              <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-400">Descripción:</span>
                <span className="font-bold text-slate-900 dark:text-white">{detailItem.description}</span>
              </div>

              <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                <span className="text-slate-400">Detalles:</span>
                <span className="font-medium text-slate-700 dark:text-zinc-200">{detailItem.details}</span>
              </div>

              {detailItem.amount && (
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-400">Total Transacción:</span>
                  <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                    {formatMoney(detailItem.amount)}
                  </span>
                </div>
              )}

              {detailItem.quantity && (
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-400">Unidades Operadas:</span>
                  <span className={`font-mono font-black text-sm ${detailItem.isEntry ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {detailItem.isEntry ? `+${detailItem.quantity}` : `-${detailItem.quantity}`} uds.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-400">Fecha y Hora:</span>
                <span className="font-mono text-slate-700 dark:text-zinc-300">
                  {formatExactDate(detailItem.createdAt).date} · {formatExactDate(detailItem.createdAt).time}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDetailItem(null)}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold text-xs transition-colors cursor-pointer"
            >
              Cerrar Detalle
            </button>
          </div>
        </Modal>
      )}

    </AppLayout>
  )
}
