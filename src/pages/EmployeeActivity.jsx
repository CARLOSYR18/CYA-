import {
  Receipt, Users, Activity, ShoppingCart, Package, ArrowUpRight, ArrowDownLeft, Clock, Search,
  FileSpreadsheet, Eye, Filter, CheckCircle2, RefreshCw, X, TrendingUp, LayoutGrid, List,
  Award, Copy, Check, CheckCircle, Boxes
} from 'lucide-react'
import ModuleHeader from '../components/ui/ModuleHeader'
import Metric from '../components/ui/Metric'
import { Breakdown, Trend, QuickActions } from '../components/ui/ModuleInsights'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
  'from-teal-600 to-teal-700',
  'from-purple-600 to-teal-600',
  'from-emerald-600 to-teal-700',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-cyan-600 to-teal-700'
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
    <AppLayout title="Actividad del equipo">
      <div className="module-page mx-auto pb-16">

        <ModuleHeader title="Actividad del equipo" description="Revisa ventas y movimientos por empleado.">
          <div className="module-actions flex">
            {/* Toggle Metrics */}
            <button
              onClick={() => setShowMetrics((v) => !v)}
              className="module-button inline-flex"
              title="Mostrar u ocultar analítica"
            >
              <TrendingUp size={15} className="text-slate-400 dark:text-zinc-400" />
              <span>{showMetrics ? 'Ocultar' : 'Ver resumen'}</span>
            </button>

            {/* Refresh Button */}
            <button
              onClick={loadAll}
              className="module-button inline-flex"
              title="Actualizar registro de auditoría"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>

            {/* Export Excel Button */}
            <button
              onClick={handleExportExcel}
              className="module-button inline-flex"
              title="Descargar reporte en Excel / CSV"
            >
              <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Exportar</span>
              <span className="sm:hidden">Excel</span>
            </button>

            {/* Primary Action Button */}
            <button
              onClick={() => navigate('/usuarios')}
              className="module-button inline-flex module-primary"
              title="Gestionar usuarios y roles"
            >
              <Users size={15} />
              <span className="hidden sm:inline">Gestionar usuarios</span>
              <span className="sm:hidden">Usuarios</span>
            </button>
          </div>
        </ModuleHeader>

        {showMetrics && (
          <div className="db-metrics">
            <Metric loading={loading} icon={Receipt} tone="teal" title="Ventas del equipo"
              value={formatMoney(stats.totalSalesAmount)} caption={`${stats.salesCount} ventas`} />
            <Metric loading={loading} icon={Boxes} tone="blue" title="Movimientos"
              value={stats.movementsCount} caption={`${stats.entriesCount} entradas · ${stats.dispatchesCount} salidas`} />
            <Metric loading={loading} icon={Award} tone="violet" title="Mayor actividad"
              value={stats.topEmployee.name} caption={`${stats.topEmployee.count} operaciones`} />
            <Metric loading={loading} icon={Clock} tone="amber" title="Última actividad"
              value={stats.latestAction?.user?.name || 'Sin registros'} caption={`${stats.latestAction ? formatRelativeTime(stats.latestAction.createdAt) : 'Sin eventos'}`} />
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (AREA CHART, DONUT, ACCIONES RÁPIDAS)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="module-insights">
            <Trend title="Actividad registrada" records={unifiedActivities} />
            <Breakdown title="Operaciones del equipo" rows={[
              ['Ventas', stats.salesCount], ['Entradas', stats.entriesCount], ['Salidas', stats.dispatchesCount]
            ]} />
            <QuickActions actions={[
              { icon: Users, label: "Usuarios y roles", onClick: () => navigate('/usuarios') },
              { icon: Package, label: "Nuevo movimiento", onClick: () => navigate('/movimientos/nuevo') },
              { icon: FileSpreadsheet, label: "Exportar actividad", onClick: handleExportExcel },
              { icon: Boxes, label: "Ver productos", onClick: () => navigate('/productos') },
            ]} />
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            3. TOOLBAR DE BÚSQUEDA Y FILTROS AVANZADOS
           ═════════════════════════════════════════════════════════ */}
        <div className="module-surface bg-white dark:bg-[#141417] p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">

            {/* Buscador de texto con botón limpiar */}
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por cliente, comprobante, producto o colaborador..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1) }}
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 rounded-xl pl-10 pr-9 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-700 transition-all font-medium"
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
                      ? 'bg-white dark:bg-teal-700 text-teal-700 dark:text-white shadow-xs'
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
                    ? 'bg-white dark:bg-zinc-700 text-teal-700 dark:text-white shadow-xs'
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
                    ? 'bg-white dark:bg-zinc-700 text-teal-700 dark:text-white shadow-xs'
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
                      ? 'bg-teal-700 text-white shadow-xs font-bold'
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
                className="text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline shrink-0 cursor-pointer ml-auto"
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
          <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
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
                            <span className="text-[10px] text-teal-700 dark:text-teal-300 font-bold mt-0.5">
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
                              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shadow-sm bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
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
                              <span className={`inline-block mt-0.5 text-[9.5px] font-bold px-2 py-0.5 rounded-md ${
                                act.user.isAi
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800'
                                  : act.user.role === 'admin'
                                  ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800'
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
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 shadow-xs">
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
                            <span className="font-mono font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400">
                              +{formatMoney(act.amount)}
                            </span>
                          ) : act.quantity ? (
                            <span className={`font-mono font-bold text-xs sm:text-sm ${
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
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                            <CheckCircle2 size={11} /> COMPLETADO
                          </span>
                        </td>

                        {/* 7. Ver Detalle Button */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDetailItem(act) }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-800 hover:bg-teal-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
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
                          <div className="w-8 h-8 rounded-full overflow-hidden border border-emerald-300 dark:border-emerald-700 shadow-xs shrink-0 bg-slate-100">
                            <img src="/assistant-avatar.jpg" alt="Asistente IA" className="w-full h-full object-cover object-top" />
                          </div>
                        ) : (
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold shadow-xs bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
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
                              ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                              : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300'
                          }`}>
                            {getRoleLabel(act.user.role, act.user.isAi)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300 block">
                          {rel}
                        </span>
                        <span className="text-[9.5px] text-slate-400 font-mono">
                          {time}
                        </span>
                      </div>
                    </div>

                    {/* Middle Row: Product info and badge */}
                    <div className="flex items-start gap-2.5 bg-slate-50/80 dark:bg-zinc-800/40 rounded-xl p-2 border border-slate-100 dark:border-zinc-800">
                      <div className="w-10 h-10 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 p-1 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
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
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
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
                        <span className={`font-bold font-mono text-xs ${
                          act.category === 'VENTA'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : act.category === 'SALIDA'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-teal-700 dark:text-teal-300'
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
                  className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-xs hover:shadow-card hover:border-slate-300 dark:hover:border-zinc-700 transition-all flex flex-col justify-between cursor-pointer group"
                >
                  <div>
                    {/* Top: Header de acción + tiempo */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      {act.category === 'VENTA' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                          <ShoppingCart size={13} /> Venta
                        </span>
                      ) : act.category === 'SALIDA' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          <ArrowUpRight size={13} /> Salida Stock
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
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
                        <h4 className="font-bold text-slate-900 dark:text-white text-sm leading-tight truncate">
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
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-bold bg-gradient-to-tr ${getAvatarGradient(act.user.name)} shrink-0`}>
                        {act.user.initials}
                      </div>
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-200 truncate max-w-[100px]">
                        {act.user.name}
                      </span>
                    </div>

                    <div className="text-right">
                      {act.amount ? (
                        <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                          +{formatMoney(act.amount)}
                        </span>
                      ) : act.quantity ? (
                        <span className={`font-mono font-bold text-sm ${act.isEntry ? 'text-emerald-600' : 'text-rose-600'}`}>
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
          <div className="module-surface bg-white dark:bg-[#141417] p-4 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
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
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                    {detailItem.actionLabel}
                  </h4>
                  <p className="text-[11px] text-slate-400 font-mono">
                    ID: {detailItem.rawId || detailItem.id}
                  </p>
                </div>
              </div>

              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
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
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold bg-gradient-to-tr ${getAvatarGradient(detailItem.user.name)} shrink-0`}>
                    {detailItem.user.initials}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white text-sm">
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
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                    {formatMoney(detailItem.amount)}
                  </span>
                </div>
              )}

              {detailItem.quantity && (
                <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-zinc-800">
                  <span className="text-slate-400">Unidades Operadas:</span>
                  <span className={`font-mono font-bold text-sm ${detailItem.isEntry ? 'text-emerald-600' : 'text-rose-600'}`}>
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
