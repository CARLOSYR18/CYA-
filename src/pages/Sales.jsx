import {
  Receipt, Wallet, ShoppingCart, Plus, Calendar, TrendingUp, Users, CreditCard, Clock,
  ShieldCheck, Check, Eye, Printer, MoreHorizontal, Search, X, CheckCircle2, FileSpreadsheet,
  RotateCcw, Pencil, AlertTriangle, ChevronLeft, ChevronRight
} from 'lucide-react'
import ModuleHeader from '../components/ui/ModuleHeader'
import { localDay } from '../utils/dashboard'
import Metric from '../components/ui/Metric'
import { Breakdown, Trend, QuickActions } from '../components/ui/ModuleInsights'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import ReceiptModal from '../components/Receipt'
import CashClosingModal from '../components/CashClosingModal'
import CustomSelect from '../components/ui/CustomSelect'
import { getShiftStatus, reopenShift, getTodayDateStr } from '../lib/cashShift'
import { exportToExcel } from '../utils/exportToExcel'
import { salesService } from '../services/salesService'
import { productsService } from '../services/productsService'
import { clientsService } from '../services/clientsService'
import { companySettingsService } from '../services/companySettingsService'
import { usersService } from '../services/usersService'
import { useAuth } from '../context/AuthContext'

/* ─── Currency & Formatting Helpers ─── */
const fmtMoney = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const fmtNumberOnly = (n) =>
  (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function formatDateTimePE(dateStr) {
  if (!dateStr) return { date: '—', time: '—', full: '—' }
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return { date: String(dateStr), time: '', full: String(dateStr) }

  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const mins = String(d.getMinutes()).padStart(2, '0')

  const date = `${day}/${month}/${year}`
  const time = `${hours}:${mins}`
  return { date, time, full: `${date} - ${time}` }
}

export default function Sales() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()

  // Backend Data States
  const [records, setSales] = useState(() => salesService.getCached?.() || [])
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [clients, setClients] = useState(() => clientsService.getCached?.() || [])
  const [company, setCompany] = useState(() => companySettingsService.getCached?.(user?.company_id) || null)
  const [sellers, setSellers] = useState(() => usersService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !salesService.hasCache?.())

  const [periodFilter, setPeriodFilter] = useState('30DAYS')

  // Full Registry Filter & Search States
  const [search, setSearch] = useState('')
  const [statusTab, setStatusTab] = useState('ALL') // 'ALL' | 'pagado' | 'pendiente'
  const [sellerFilter, setSellerFilter] = useState('ALL')
  const [sortBy, setSortBy] = useState('recent') // 'recent' | 'amount_desc' | 'amount_asc' | 'client_asc'

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Active Menu Dropdown for row actions
  const [activeMenuId, setActiveMenuId] = useState(null)

  // Modals & Action States
  const [viewingSale, setViewingSale] = useState(null)
  const [viewingReceipt, setViewingReceipt] = useState(null)

  // Edit Sale Modal
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingSale, setEditingSale] = useState(null)
  const [editForm, setEditForm] = useState({ clientName: '', clientPhone: '', datetimeLocal: '' })
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')

  // Void / Cancel Sale Modal
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [cancelReason, setCancelReason] = useState('Devolución de cliente')
  const [deleting, setDeleting] = useState(false)

  // Cierre de Caja / Arqueo de Turno
  const [cashClosingOpen, setCashClosingOpen] = useState(false)
  const [shiftStatus, setShiftStatus] = useState(() => getShiftStatus(getTodayDateStr()))

  useEffect(() => {
    const syncShift = () => setShiftStatus(getShiftStatus(getTodayDateStr()))
    window.addEventListener('cya_shift_changed', syncShift)
    window.addEventListener('storage', syncShift)
    return () => {
      window.removeEventListener('cya_shift_changed', syncShift)
      window.removeEventListener('storage', syncShift)
    }
  }, [])

  // Quick Settlement Modal
  const [settlingSale, setSettlingSale] = useState(null)
  const [settling, setSettling] = useState(false)

  // Clipboard feedback
  const [copiedId, setCopiedId] = useState(null)

  // Success Toast
  const [successToast, setSuccessToast] = useState(
    location.state?.created
      ? `Venta #${location.state?.saleId ? String(location.state.saleId).slice(-4).toUpperCase() : ''} registrada exitosamente`
      : ''
  )

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [successToast])

  // Close menus when clicking outside
  useEffect(() => {
    const handleWindowClick = () => setActiveMenuId(null)
    window.addEventListener('click', handleWindowClick)
    return () => window.removeEventListener('click', handleWindowClick)
  }, [])

  // Load Real Data from Supabase
  async function loadAll() {
    if (!salesService.hasCache?.()) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 4000)

    try {
      const [s, p, c, comp, u] = await Promise.all([
        salesService.list().catch(() => []),
        productsService.list().catch(() => []),
        clientsService.list().catch(() => []),
        companySettingsService.get().catch(() => null),
        usersService.list().catch(() => [])
      ])
      setSales(s || [])
      setProducts(p || [])
      setClients(c || [])
      setCompany(comp || null)
      setSellers(u || [])
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    const handleInvalidated = () => loadAll({ forceRefresh: true, silent: true })
    window.addEventListener('cya_cache_invalidated', handleInvalidated)
    return () => window.removeEventListener('cya_cache_invalidated', handleInvalidated)
  }, [])

  const sales = useMemo(() => {
    const directory = new Map(clients.map(client => [client.id, client]))
    return records.map(sale => {
      const client = directory.get(sale.client_id)
      return {
        ...sale,
        client,
        client_name: client?.name || sale.client_name || '',
        client_phone: client?.phone || sale.client_phone || '',
      }
    })
  }, [records, clients])

  // Product Map
  const productMap = useMemo(() => {
    const map = {}
    products.forEach((p) => { map[p.id] = p })
    return map
  }, [products])

  // Seller Lookup Map
  const sellerMap = useMemo(() => {
    const map = {}
    sellers.forEach((u) => {
      if (u.id) map[u.id] = u
      if (u.email) map[u.email.toLowerCase()] = u
    })
    return map
  }, [sellers])

  // Resolve Seller Name and Role
  const resolveSeller = (sale) => {
    if (sale.seller_name && sale.seller_name !== 'Usuario' && sale.seller_name !== 'Admin') {
      return { name: sale.seller_name, role: sale.seller_role || 'Vendedor' }
    }
    const matched = sellerMap[sale.user_id] || sellerMap[sale.created_by] || sellerMap[sale.seller_email?.toLowerCase()]
    if (matched) {
      return {
        name: matched.full_name || matched.name || matched.email?.split('@')[0],
        role: matched.role === 'admin' ? 'Administrador' : 'Empleado'
      }
    }
    if (sale.seller_email) {
      return { name: sale.seller_email.split('@')[0], role: 'Vendedor' }
    }
    return { name: 'Ventas', role: 'Operador' }
  }

  // Format voucher code matching legal standard (e.g. F001-001248, B001-001246, NV01-001245)
  const formatVoucherCode = (sale) => {
    if (!sale) return ''
    if (sale.invoice_number) return sale.invoice_number
    const rawId = String(sale.id || '').replace(/\D/g, '') || String(sale.id || '')
    const numPart = rawId.length >= 6 ? rawId.slice(-6) : rawId.padStart(6, '0')
    const type = (sale.receipt_type || '').toLowerCase()
    const prefix = type === 'factura' ? 'F001' : type === 'nota' ? 'NV01' : 'B001'
    return `${prefix}-${numPart}`
  }

  // Copy to clipboard helper
  const handleCopy = (text, id) => {
    navigator.clipboard?.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1800)
  }

  const today = localDay(new Date())
  const days = { TODAY: 1, '7DAYS': 7, '30DAYS': 30, MONTH: Number(today.slice(-2)) }[periodFilter]
  const salesInPeriod = useMemo(() => {
    if (!days) return sales
    const first = localDay(Date.parse(today + 'T12:00:00Z') - (days - 1) * 86400000)
    return sales.filter(sale => {
      const day = localDay(sale.created_at)
      return day >= first && day <= today
    })
  }, [sales, today, days])

  // Filtered & Sorted Sales for Comprehensive Table
  const filteredSales = useMemo(() => {
    let result = [...salesInPeriod]

    // 1. Status Filter Tab
    if (statusTab === 'pagado') {
      result = result.filter((s) => s.status === 'pagado')
    } else if (statusTab === 'pendiente') {
      result = result.filter((s) => s.status === 'pendiente')
    } else if (statusTab === 'anulado') {
      result = result.filter((s) => s.status === 'anulado')
    }

    // 2. Seller Filter
    if (sellerFilter !== 'ALL') {
      result = result.filter((s) => {
        const sellerInfo = resolveSeller(s)
        return (
          s.user_id === sellerFilter || s.created_by === sellerFilter ||
          s.seller_email === sellerFilter ||
          sellerInfo.name.toLowerCase() === sellerFilter.toLowerCase()
        )
      })
    }

    // 3. Omni Search Query
    if (search.trim()) {
      const q = search.toLowerCase().trim()
      result = result.filter((s) => {
        const code = String(s.id || '').toLowerCase()
        const voucher = formatVoucherCode(s).toLowerCase()
        const client = String(s.client_name || '').toLowerCase()
        const phone = String(s.client_phone || '').toLowerCase()
        const document = String(s.client?.ruc || '').toLowerCase()
        const seller = resolveSeller(s).name.toLowerCase()
        const itemsMatch = s.items?.some((it) => {
          const pr = productMap[it.product_id]
          const name = (pr?.name || it.name || '').toLowerCase()
          const sku = (pr?.sku || it.sku || '').toLowerCase()
          return name.includes(q) || sku.includes(q)
        })
        return (
          code.includes(q) ||
          voucher.includes(q) ||
          client.includes(q) ||
          phone.includes(q) ||
          document.includes(q) ||
          seller.includes(q) ||
          itemsMatch
        )
      })
    }

    // 4. Sorting
    result.sort((a, b) => {
      if (sortBy === 'amount_desc') {
        return (Number(b.total) || 0) - (Number(a.total) || 0)
      }
      if (sortBy === 'amount_asc') {
        return (Number(a.total) || 0) - (Number(b.total) || 0)
      }
      if (sortBy === 'client_asc') {
        return String(a.client_name || '').localeCompare(String(b.client_name || ''))
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    })

    return result
  }, [salesInPeriod, statusTab, sellerFilter, search, sortBy, productMap, sellerMap])

  // Statistics for the 4 KPI Cards (Excluyendo ventas anuladas para rigor financiero)
  const stats = useMemo(() => {
    const validSales = salesInPeriod.filter((s) => s.status !== 'anulado')
    const totalAmount = validSales.reduce((sum, s) => sum + (Number(s.total) || 0), 0)
    const vouchersCount = validSales.length

    // Distinct clients served in period
    const uniqueClientsSet = new Set()
    validSales.forEach((s) => {
      if (s.client_name) uniqueClientsSet.add(s.client_name.trim().toLowerCase())
      else if (s.client_id) uniqueClientsSet.add(s.client_id)
    })
    const clientsCount = uniqueClientsSet.size

    const avgTicket = vouchersCount > 0 ? totalAmount / vouchersCount : 0

    return {
      totalAmount,
      vouchersCount,
      paidCount: validSales.filter(s => s.status === 'pagado').length,
      pendingCount: validSales.filter(s => s.status === 'pendiente').length,
      clientsCount,
      avgTicket
    }
  }, [salesInPeriod])

  // Payment Breakdown Telemetry
  const paymentStats = useMemo(() => {
    const totals = { efectivo: 0, yape: 0, transfer: 0, tarjeta: 0, otros: 0, total: 0 }
    for (const sale of salesInPeriod) {
      if (sale.status !== 'pagado') continue
      const method = (sale.payment_method || 'efectivo').toLowerCase()
      const amount = Number(sale.total) || 0
      totals.total += amount
      if (/yape|plin/.test(method)) totals.yape += amount
      else if (/transf|banc/.test(method)) totals.transfer += amount
      else if (/pos|tarj|card/.test(method)) totals.tarjeta += amount
      else if (/efectivo|cash/.test(method)) totals.efectivo += amount
      else totals.otros += amount
    }
    return totals
  }, [salesInPeriod])

  // Pagination Calculation
  const totalPages = Math.max(1, Math.ceil(filteredSales.length / pageSize))
  const page = Math.min(currentPage, totalPages)
  const start = (page - 1) * pageSize
  const paginatedSales = filteredSales.slice(start, start + pageSize)

  useEffect(() => {
    setCurrentPage(1)
    setActiveMenuId(null)
  }, [search, statusTab, sellerFilter, sortBy, periodFilter])

  // Reset Filters
  const resetFilters = () => {
    setSearch('')
    setStatusTab('ALL')
    setSellerFilter('ALL')
    setSortBy('recent')
    setCurrentPage(1)
  }

  // Quick Settlement of Pending Sale
  const handleQuickSettle = async () => {
    if (!settlingSale) return
    setSettling(true)
    try {
      await salesService.update(settlingSale.id, {
        status: 'pagado'
      })
      await loadAll()
      setSuccessToast(`Venta #${String(settlingSale.id).slice(-4).toUpperCase()} marcada como pagada.`)
      setSettlingSale(null)
    } catch (err) {
      alert(err.message || 'Error al liquidar venta')
    } finally {
      setSettling(false)
    }
  }

  // Edit Sale Details
  const handleOpenEdit = (sale) => {
    setEditingSale(sale)
    const dt = sale.created_at ? new Date(sale.created_at) : new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const localIso = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
    setEditForm({
      clientName: sale.client_name || '',
      clientPhone: sale.client_phone || '',
      datetimeLocal: localIso
    })
    setEditError('')
    setEditModalOpen(true)
  }

  const handleSaveEdit = async () => {
    if (!editingSale) return
    setSavingEdit(true)
    setEditError('')
    try {
      const updates = {}
      const name = editForm.clientName.trim()
      const phone = editForm.clientPhone.trim()
      if (name !== editingSale.client_name || phone !== editingSale.client_phone) {
        if (!name) throw new Error('Indica el nombre del cliente.')
        updates.client_name = name
        updates.client_phone = phone
      }
      if (editForm.datetimeLocal) {
        const parsed = new Date(editForm.datetimeLocal)
        if (!isNaN(parsed.getTime()) && Math.floor(parsed.getTime() / 60000) !== Math.floor(Date.parse(editingSale.created_at) / 60000)) {
          updates.created_at = parsed.toISOString()
        }
      }
      await salesService.correct(editingSale.id, updates)
      await loadAll()
      setEditModalOpen(false)
      setEditingSale(null)
      setSuccessToast('Datos de la venta actualizados.')
    } catch (err) {
      setEditError(err.message || 'Error al guardar los cambios.')
    } finally {
      setSavingEdit(false)
    }
  }

  // Void / Cancel Sale with automatic stock return
  const handleCancelSale = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    try {
      await salesService.cancel(confirmDelete.id, {
        reason: cancelReason || 'Devolución de cliente',
        userId: user?.id || null
      })
      await loadAll()
      setSuccessToast(`Venta #${String(confirmDelete.id).slice(-4).toUpperCase()} anulada y stock devuelto a almacén exitosamente.`)
      setConfirmDelete(null)
      setCancelReason('Devolución de cliente')
    } catch (err) {
      alert(err.message || 'Error al anular la venta.')
    } finally {
      setDeleting(false)
    }
  }

  // Export to Excel / CSV con UTF-8 BOM
  const handleExportExcel = (rows) => {
    if (rows.length === 0) {
      alert('No hay ventas disponibles para exportar.')
      return
    }

    exportToExcel({
      filename: `Ventas_Facturacion_${new Date().toISOString().slice(0, 10)}`,
      columns: [
        { header: 'N° Comprobante', accessor: (s) => formatVoucherCode(s) },
        { header: 'Fecha y Hora', accessor: (s) => formatDateTimePE(s.created_at).full },
        { header: 'Cliente', accessor: (s) => s.client_name || 'Cliente General' },
        { header: 'Teléfono / Documento', accessor: (s) => s.client_phone || '' },
        { header: 'Vendedor', accessor: (s) => resolveSeller(s).name },
        { header: 'Método de Pago', accessor: (s) => (s.payment_method || 'Efectivo').toUpperCase() },
        {
          header: 'Estado',
          accessor: (s) => (s.status === 'anulado' ? 'ANULADO' : s.status === 'pagado' ? 'PAGADO' : 'PENDIENTE')
        },
        { header: 'Total (S/)', accessor: (s) => (Number(s.total) || 0).toFixed(2) }
      ],
      data: rows
    })
  }

  return (
    <AppLayout title="Ventas y facturación">
      <div className="module-page mx-auto pb-24 sm:pb-16">

        {/* ═════════════════════════════════════════════════════════
            SUCCESS TOAST
           ═════════════════════════════════════════════════════════ */}
        {successToast && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs animate-slide-up">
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

        <ModuleHeader title="Ventas y facturación" description="Consulta comprobantes, cobros y movimientos de caja.">
          <div className="module-actions flex">
            {/* Date Filter Dropdown */}
            <div className="w-[125px] sm:w-[135px] shrink-0">
              <CustomSelect
                compact
                icon={Calendar}
                searchable={false}
                value={periodFilter}
                onChange={(e) => {
                  setPeriodFilter(e.target.value)
                  setCurrentPage(1)
                }}
                options={[
                  { value: 'TODAY', label: 'Hoy' },
                  { value: '7DAYS', label: '7 días' },
                  { value: '30DAYS', label: '30 días' },
                  { value: 'MONTH', label: 'Este mes' },
                  { value: 'ALL', label: 'Histórico' }
                ]}
              />
            </div>

            {/* Arqueo Secondary Button */}
            <button
              type="button"
              onClick={() => setCashClosingOpen(true)}
              className="module-button inline-flex"
              title="Cierre de caja y arqueo de turno"
            >
              <CreditCard size={13} className="text-amber-600 dark:text-amber-400" />
              <span>Arqueo</span>
            </button>

            {/* Exportar (Hidden on mobile) */}
            <button
              type="button"
              onClick={() => handleExportExcel(salesInPeriod)}
              className="module-button hidden sm:inline-flex"
              title="Exportar todas las ventas del periodo"
            >
              <FileSpreadsheet size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Exportar</span>
            </button>

            {/* + Nueva Venta Primary Action */}
            <button
              onClick={() => navigate('/ventas/nueva')}
              className="module-button inline-flex module-primary"
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>Nueva Venta</span>
            </button>
          </div>
        </ModuleHeader>

        <div className="db-metrics">
          <Metric loading={loading} icon={TrendingUp} tone="teal" title="Total facturado"
            value={fmtMoney(stats.totalAmount)} caption={`${stats.vouchersCount} comprobantes válidos`} />
          <Metric loading={loading} icon={Receipt} tone="blue" title="Comprobantes"
            value={stats.vouchersCount} caption={`${stats.paidCount} pagados · ${stats.pendingCount} pendientes`} />
          <Metric loading={loading} icon={Users} tone="violet" title="Ticket promedio"
            value={fmtMoney(stats.avgTicket)} caption={`${stats.clientsCount} clientes identificados`} />
          <Metric loading={loading} icon={Wallet} tone="amber" title="Cobros en efectivo"
            value={fmtMoney(paymentStats.efectivo)} caption="Ver arqueo de caja" onClick={() => setCashClosingOpen(true)} />
        </div>

        <div className="module-insights">
            <Trend title="Ventas" days={days} records={salesInPeriod.filter(s => s.status !== 'anulado')} amount={s => s.total} format={fmtMoney} />
          <Breakdown title="Medios de cobro" format={fmtMoney} rows={[
            ['Efectivo', paymentStats.efectivo], ['Yape y Plin', paymentStats.yape],
            ['Transferencia', paymentStats.transfer], ['Tarjeta', paymentStats.tarjeta], ['Otros', paymentStats.otros]
          ]} />
          <QuickActions actions={[
            { icon: ShoppingCart, label: "Nueva venta", onClick: () => navigate('/ventas/nueva') },
            { icon: CreditCard, label: "Arqueo de caja", onClick: () => setCashClosingOpen(true) },
            { icon: Users, label: "Ver clientes", onClick: () => navigate('/clientes') },
          ]} />
        </div>

        {/* ═════════════════════════════════════════════════════════
            3. BOTTOM SECTION: ÚLTIMAS VENTAS & ESTADO DEL SISTEMA
           ═════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Table Card: Últimas Ventas */}
          <div className="module-surface lg:col-span-8 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-teal-600 dark:text-teal-300 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Registro de ventas
                </h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 font-semibold font-mono">
                  {filteredSales.length} {filteredSales.length === 1 ? 'operación' : 'operaciones'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCashClosingOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Cierre de Caja & Arqueo Diario"
                >
                  <CreditCard size={14} className="text-amber-600" />
                  <span className="hidden sm:inline">Arqueo</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportExcel(filteredSales)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 dark:bg-zinc-800 dark:hover:bg-emerald-950/40 text-slate-700 hover:text-emerald-700 dark:text-zinc-300 dark:hover:text-emerald-400 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Exportar resultados filtrados a Excel" aria-label="Exportar resultados filtrados a Excel"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600" />
                  <span className="hidden sm:inline">Excel</span>
                </button>
              </div>
            </div>

            {/* In-place search & filter tabs (Always Visible) */}
            <div className="space-y-2 mb-4 pb-3 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex flex-col items-stretch gap-2">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Buscar ventas" placeholder="Cliente, comprobante o producto"
                    className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-slate-800 dark:text-zinc-100 placeholder:text-slate-400 outline-none focus:border-teal-600"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 pb-0.5">
                  <button
                    type="button"
                    onClick={() => setStatusTab('ALL')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      statusTab === 'ALL'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200'
                    }`}
                  >
                    Todas ({salesInPeriod.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusTab('pagado')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      statusTab === 'pagado'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200'
                    }`}
                  >
                    Pagadas ({salesInPeriod.filter((s) => s.status === 'pagado').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusTab('pendiente')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      statusTab === 'pendiente'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200'
                    }`}
                  >
                    Pendientes ({salesInPeriod.filter((s) => s.status === 'pendiente').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusTab('anulado')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                      statusTab === 'anulado'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200'
                    }`}
                  >
                    Anuladas ({salesInPeriod.filter((s) => s.status === 'anulado').length})
                  </button>
                </div>
              </div>
            </div>

            {/* Table */}
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center text-center">
                <div className="w-8 h-8 rounded-full border-2 border-teal-600 border-t-transparent animate-spin mb-2" />
                <p className="text-xs text-slate-500">Cargando ventas…</p>
              </div>
            ) : paginatedSales.length === 0 ? (
              <div className="py-10 text-center text-slate-500 text-xs">
                {search.trim() || statusTab !== 'ALL' ? (
                  <>
                    No hay ventas con estos filtros.
                    <button type="button" className="db-link ml-2" onClick={resetFilters}>Limpiar filtros</button>
                  </>
                ) : 'No hay ventas registradas en este periodo.'}
              </div>
            ) : (
              <>
                {/* Desktop View: Traditional Table (hidden on mobile, visible on sm+) */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-zinc-800/80 text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                        <th className="pb-3 px-2">N° Comprobante</th>
                        <th className="pb-3 px-3">Cliente</th>
                        <th className="pb-3 px-3">Fecha y Hora</th>
                        <th className="pb-3 px-3">Total</th>
                        <th className="pb-3 px-3">Estado</th>
                        <th className="pb-3 px-2 text-right">Acciones</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                      {paginatedSales.map((s) => {
                        const voucher = formatVoucherCode(s)
                        const { full } = formatDateTimePE(s.created_at)
                        const isPaid = s.status === 'pagado'
                        const isMenuOpen = activeMenuId === s.id

                        return (
                          <tr
                            key={s.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                          >
                            {/* N° Comprobante */}
                            <td className="py-3 px-2 font-mono font-semibold text-slate-900 dark:text-zinc-200 whitespace-nowrap">
                              {voucher}
                            </td>

                            {/* Cliente */}
                            <td className="py-3 px-3 font-medium text-slate-800 dark:text-zinc-300 truncate max-w-[160px]">
                              {s.client_name || 'Cliente General'}
                            </td>

                            {/* Fecha y Hora */}
                            <td className="py-3 px-3 text-slate-500 dark:text-zinc-400 font-mono text-[11px] whitespace-nowrap">
                              {full}
                            </td>

                            {/* Total */}
                            <td className="py-3 px-3 font-bold font-mono text-slate-900 dark:text-white whitespace-nowrap">
                              {fmtMoney(s.total)}
                            </td>

                            {/* Estado (dot format matching reference) */}
                            <td className="py-3 px-3 whitespace-nowrap">
                              {s.status === 'anulado' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                                  <span>Anulada</span>
                                </span>
                              ) : isPaid ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                  <span>Pagado</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                  <span>Pendiente</span>
                                </span>
                              )}
                            </td>

                            {/* Acciones (eye, printer, more) */}
                            <td className="py-3 px-2 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {/* View detail */}
                                <button
                                  type="button"
                                  onClick={() => setViewingSale(s)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-blue-400 hover:bg-teal-50 dark:hover:bg-teal-900/30 transition-colors"
                                  title="Ver detalles"
                                >
                                  <Eye size={15} />
                                </button>

                                {/* Print Receipt */}
                                <button
                                  type="button"
                                  onClick={() => setViewingReceipt(s)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-blue-400 hover:bg-teal-50 dark:hover:bg-teal-900/30 transition-colors"
                                  title="Imprimir ticket / comprobante"
                                >
                                  <Printer size={15} />
                                </button>

                                {/* More menu */}
                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setActiveMenuId(isMenuOpen ? null : s.id)
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                                    title="Más opciones"
                                  >
                                    <MoreHorizontal size={15} />
                                  </button>

                                  {isMenuOpen && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-[#18181b] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-lg p-1 z-30 animate-fade-in text-left text-xs"
                                    >
                                      {!isPaid && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveMenuId(null)
                                            setSettlingSale(s)
                                          }}
                                          className="w-full px-2.5 py-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold flex items-center gap-2"
                                        >
                                          <CheckCircle2 size={13} />
                                          <span>Marcar Pagado</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setActiveMenuId(null)
                                          handleOpenEdit(s)
                                        }}
                                        className="w-full px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                                      >
                                        <Pencil size={13} />
                                        <span>Editar datos</span>
                                      </button>
                                      {s.status !== 'anulado' ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveMenuId(null)
                                            setConfirmDelete(s)
                                          }}
                                          className="w-full px-2.5 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer font-medium"
                                        >
                                          <RotateCcw size={13} />
                                          <span>Anular venta & retornar stock</span>
                                        </button>
                                      ) : (
                                        <span className="block px-2.5 py-1.5 text-[11px] font-semibold text-rose-500 dark:text-rose-400/80 italic">
                                          Venta Anulada (Stock devuelto)
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile View: High-End Responsive Card List (visible only on mobile sm:hidden) */}
                <div className="block sm:hidden divide-y divide-slate-100 dark:divide-zinc-800">
                  {paginatedSales.map((s) => {
                    const voucher = formatVoucherCode(s)
                    const { full } = formatDateTimePE(s.created_at)
                    const isPaid = s.status === 'pagado'
                    const isMenuOpen = activeMenuId === s.id

                    return (
                      <div
                        key={s.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2"
                      >
                        {/* Row 1: Comprobante & Estado */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-xs text-teal-600 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200/60 dark:border-teal-800/40 px-2 py-0.5 rounded-md">
                            {voucher}
                          </span>
                          {s.status === 'anulado' ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-0.5 rounded-full border border-rose-200/50 dark:border-rose-800/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              <span>Anulada</span>
                            </span>
                          ) : isPaid ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-0.5 rounded-full border border-emerald-200/50 dark:border-emerald-800/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>Pagado</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 px-2.5 py-0.5 rounded-full border border-amber-200/50 dark:border-amber-800/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              <span>Pendiente</span>
                            </span>
                          )}
                        </div>

                        {/* Row 2: Cliente & Fecha/Hora */}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <Users size={13} className="text-slate-400 shrink-0" />
                            <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                              {s.client_name || 'Cliente General'}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 shrink-0">
                            {full}
                          </span>
                        </div>

                        {/* Row 3: Total & Actions */}
                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-zinc-800/60">
                          <div>
                            <span className="text-[10px] uppercase font-bold text-slate-400 block leading-tight">
                              Total
                            </span>
                            <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                              {fmtMoney(s.total)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingSale(s)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-blue-400 hover:bg-teal-50 dark:hover:bg-teal-900/30 transition-colors"
                              title="Ver detalles"
                            >
                              <Eye size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setViewingReceipt(s)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-blue-400 hover:bg-teal-50 dark:hover:bg-teal-900/30 transition-colors"
                              title="Imprimir ticket"
                            >
                              <Printer size={15} />
                            </button>

                            <div className="relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setActiveMenuId(isMenuOpen ? null : s.id)
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                                title="Más opciones"
                              >
                                <MoreHorizontal size={15} />
                              </button>

                              {isMenuOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 bottom-full mb-1 w-44 bg-white dark:bg-[#18181b] border border-slate-200 dark:border-zinc-700 rounded-xl shadow-lg p-1 z-30 animate-fade-in text-left text-xs"
                                >
                                  {!isPaid && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null)
                                        setSettlingSale(s)
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold flex items-center gap-2"
                                    >
                                      <CheckCircle2 size={13} />
                                      <span>Marcar Pagado</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveMenuId(null)
                                      handleOpenEdit(s)
                                    }}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                                  >
                                    <Pencil size={13} />
                                    <span>Editar datos</span>
                                  </button>
                                  {s.status !== 'anulado' ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveMenuId(null)
                                        setConfirmDelete(s)
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer font-medium"
                                    >
                                      <RotateCcw size={13} />
                                      <span>Anular venta & retornar stock</span>
                                    </button>
                                  ) : (
                                    <span className="block px-2.5 py-1.5 text-[11px] font-semibold text-rose-500 dark:text-rose-400/80 italic">
                                      Venta Anulada (Stock devuelto)
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {totalPages > 1 && (
                  <nav aria-label="Páginas de ventas" className="db-between db-pager">
                    <span aria-live="polite">{start + 1}–{start + paginatedSales.length} de {filteredSales.length} ventas</span>
                    <div className="db-flex">
                      <button type="button" className="db-icon disabled:opacity-40" disabled={page === 1} aria-label="Página anterior" onClick={() => setCurrentPage(page - 1)}><ChevronLeft size={16} /></button>
                      {page} / {totalPages}
                      <button type="button" className="db-icon disabled:opacity-40" disabled={page === totalPages} aria-label="Página siguiente" onClick={() => setCurrentPage(page + 1)}><ChevronRight size={16} /></button>
                    </div>
                  </nav>
                )}
              </>
            )}
          </div>

          {/* Right Card: Control de Caja & Auditoría Fiscal (Enterprise Cash Register Monitor) */}
          <div className="module-surface lg:col-span-4 bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Control de caja
                  </h3>
                </div>
                {shiftStatus.isClosed ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded font-mono">
                    ● Turno Cerrado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded font-mono">
                    ● Turno Abierto
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mb-4">
                Cobros del periodo seleccionado
              </p>

              {/* Cash Balance Display Box */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 space-y-2 mb-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                  <span>Efectivo</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white text-base">
                    {fmtMoney(paymentStats.efectivo)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-200/60 dark:border-zinc-700">
                  <span>Otros medios</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-zinc-300">
                    {fmtMoney(paymentStats.total - paymentStats.efectivo)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Comprobantes del periodo</span>
                  <span className="font-mono font-bold text-teal-600 dark:text-teal-300">
                    {stats.vouchersCount} docs
                  </span>
                </div>
              </div>

              {/* Action Button: Arqueo / Abrir Turno */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setCashClosingOpen(true)}
                  className="w-full py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Emitir Reporte de Arqueo (80mm)</span>
                </button>
                {shiftStatus.isClosed && (
                  <button
                    type="button"
                    onClick={() => reopenShift(getTodayDateStr())}
                    className="w-full py-2 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>Abrir Nuevo Turno para Vender</span>
                  </button>
                )}
              </div>
            </div>

          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            MODAL 1: DETALLE COMPLETO DE VENTA
           ═════════════════════════════════════════════════════════ */}
        {viewingSale && (
          <Modal
            open={!!viewingSale}
            onClose={() => setViewingSale(null)}
            title={`Comprobante ${formatVoucherCode(viewingSale)}`}
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/50">
                <div>
                  <p className="text-slate-400 font-semibold">Cliente</p>
                  <p className="font-bold text-slate-800 dark:text-zinc-100 uppercase">
                    {viewingSale.client_name || 'Cliente General'}
                  </p>
                  {viewingSale.client_phone && (
                    <p className="text-slate-500">{viewingSale.client_phone}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-slate-400 font-semibold">Fecha y Hora</p>
                  <p className="font-bold text-slate-800 dark:text-zinc-100 font-mono">
                    {formatDateTimePE(viewingSale.created_at).full}
                  </p>
                  <p className="mt-1">
                    {viewingSale.status === 'pagado' ? (
                      <span className="text-emerald-600 font-bold">● Pagado</span>
                    ) : (
                      <span className="text-amber-600 font-bold">● Pendiente</span>
                    )}
                  </p>
                </div>
              </div>

              <div>
                <p className="font-bold text-slate-700 dark:text-zinc-300 mb-2">Artículos Facturados</p>
                <div className="border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-800/60 text-[11px] font-bold text-slate-500">
                      <tr>
                        <th className="p-2">Artículo</th>
                        <th className="p-2 text-center">Cant.</th>
                        <th className="p-2 text-right">Precio Unit.</th>
                        <th className="p-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {(viewingSale.items || []).map((it, idx) => {
                        const pr = productMap[it.product_id]
                        const name = pr?.name || it.name || 'Producto'
                        const qty = Number(it.quantity) || 1
                        const price = Number(it.unit_price) || 0
                        return (
                          <tr key={idx}>
                            <td className="p-2 font-medium text-slate-800 dark:text-zinc-200">{name}</td>
                            <td className="p-2 text-center font-mono">{qty}</td>
                            <td className="p-2 text-right font-mono">{fmtMoney(price)}</td>
                            <td className="p-2 text-right font-mono font-bold">{fmtMoney(qty * price)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-zinc-800">
                <span className="font-bold text-slate-700 dark:text-zinc-300">Total Liquidado</span>
                <span className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {fmtMoney(viewingSale.total)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewingReceipt(viewingSale)
                    setViewingSale(null)
                  }}
                  className="btn-primary text-xs flex items-center gap-1.5"
                >
                  <Printer size={14} />
                  <span>Imprimir Ticket</span>
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL 2: TICKET / RECIBO MODAL (CENTERED MODAL)
           ═════════════════════════════════════════════════════════ */}
        {viewingReceipt && (
          <Modal
            open={!!viewingReceipt}
            onClose={() => setViewingReceipt(null)}
            title={`Comprobante — ${formatVoucherCode(viewingReceipt)}`}
            width="max-w-md"
          >
            <ReceiptModal
              sale={viewingReceipt}
              client={viewingReceipt.client}
              products={products}
              company={company}
              onClose={() => setViewingReceipt(null)}
            />
          </Modal>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL 3: LIQUIDAR COBRO
           ═════════════════════════════════════════════════════════ */}
        {settlingSale && (
          <Modal
            open={!!settlingSale}
            onClose={() => setSettlingSale(null)}
            title="Confirmar Cobro"
          >
            <div className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-zinc-300">
                ¿Confirmas la liquidación y cobro total de la venta{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {formatVoucherCode(settlingSale)}
                </strong>{' '}
                del cliente <strong>{settlingSale.client_name || 'General'}</strong> por un importe de{' '}
                <strong className="font-mono text-emerald-600">{fmtMoney(settlingSale.total)}</strong>?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={settling}
                  onClick={() => setSettlingSale(null)}
                  className="btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={settling}
                  onClick={handleQuickSettle}
                  className="btn-primary text-xs bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1.5"
                >
                  <CheckCircle2 size={14} />
                  <span>{settling ? 'Procesando…' : 'Confirmar Cobro'}</span>
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL 4: EDITAR DATOS DE VENTA
           ═════════════════════════════════════════════════════════ */}
        {editModalOpen && editingSale && (
          <Modal
            open={editModalOpen}
            onClose={() => setEditModalOpen(false)}
            title={`Editar ${formatVoucherCode(editingSale)}`}
          >
            <div className="space-y-3.5 text-xs">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 flex items-center gap-2">
                  <AlertTriangle size={14} />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  Nombre del Cliente
                </label>
                <input
                  type="text"
                  value={editForm.clientName}
                  onChange={(e) => setEditForm((f) => ({ ...f, clientName: e.target.value }))}
                  placeholder="Ej. Juan Pérez"
                  className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-white outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  Teléfono / Documento
                </label>
                <input
                  type="text"
                  value={editForm.clientPhone}
                  onChange={(e) => setEditForm((f) => ({ ...f, clientPhone: e.target.value }))}
                  placeholder="Ej. 987654321"
                  className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-white outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1">
                  Fecha y Hora de Emisión
                </label>
                <input
                  type="datetime-local"
                  value={editForm.datetimeLocal}
                  onChange={(e) => setEditForm((f) => ({ ...f, datetimeLocal: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs text-slate-800 dark:text-white outline-none focus:border-teal-600 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditModalOpen(false)}
                  className="btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveEdit}
                  className="btn-primary text-xs flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>{savingEdit ? 'Guardando…' : 'Guardar Cambios'}</span>
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL 5: CONFIRMAR ANULACIÓN CON RETORNO A STOCK
           ═════════════════════════════════════════════════════════ */}
        {confirmDelete && (
          <Modal
            open={!!confirmDelete}
            onClose={() => setConfirmDelete(null)}
            title="Anular Comprobante de Venta & Retorno a Stock"
          >
            <div className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-900 dark:text-rose-200 flex items-start gap-3">
                <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-sm">¿Confirmas la anulación de esta venta?</p>
                  <p className="mt-1 text-slate-600 dark:text-zinc-300 leading-relaxed">
                    Se anulará el comprobante <strong>{formatVoucherCode(confirmDelete)}</strong> del cliente <strong>{confirmDelete.client_name || 'General'}</strong> por un importe de <strong className="font-mono">{fmtMoney(confirmDelete.total)}</strong>.
                  </p>
                  <p className="mt-1.5 font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <RotateCcw size={13} />
                    <span>Los productos retornarán automáticamente al inventario físico en el Kardex.</span>
                  </p>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
                  Motivo de Anulación / Devolución:
                </label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ej: Devolución de cliente, error de emisión, etc."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500 font-medium"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(null)}
                  className="btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleCancelSale}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw size={14} />
                  <span>{deleting ? 'Anulando y reingresando stock…' : 'Anular y Retornar a Stock'}</span>
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL 6: CIERRE DE CAJA & ARQUEO DE TURNO
           ═════════════════════════════════════════════════════════ */}
        <CashClosingModal
          open={cashClosingOpen}
          onClose={() => setCashClosingOpen(false)}
          sales={sales}
          company={company}
          currentUser={user}
        />

      </div>
    </AppLayout>
  )
}
