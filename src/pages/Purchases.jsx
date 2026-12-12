import {
  ShoppingBag, PackageCheck, Plus, Truck, CheckCircle2, Clock, FileSpreadsheet, RotateCcw,
  Calendar, ChevronLeft, ChevronRight, Eye, Package, Building2, X, ShieldCheck
} from 'lucide-react'
import ModuleHeader from '../components/ui/ModuleHeader'
import Metric from '../components/ui/Metric'
import { Breakdown, Trend, QuickActions } from '../components/ui/ModuleInsights'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import StatusBadge from '../components/ui/StatusBadge'
import CustomSelect from '../components/ui/CustomSelect'
import { purchasesService } from '../services/purchasesService'
import { suppliersService } from '../services/suppliersService'
import { productsService } from '../services/productsService'
import { useAuth } from '../context/AuthContext'

/* ─── Currency & Formatting Helpers ─── */
const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const fmtNumberOnly = (n) =>
  (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const formatDatePE = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  const hours = String(d.getHours()).padStart(2, '0')
  const mins = String(d.getMinutes()).padStart(2, '0')
  return `${day}/${month}/${year} ${hours}:${mins}`
}

export default function Purchases() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()

  const [purchases, setPurchases] = useState(() => purchasesService.getCached?.() || [])
  const [suppliers, setSuppliers] = useState(() => suppliersService.getCached?.() || [])
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !purchasesService.hasCache?.())

  // Filter Form States
  const [filterSupplier, setFilterSupplier] = useState('')
  const [filterOrderNum, setFilterOrderNum] = useState('')
  const [filterStatus, setFilterStatus] = useState('TODOS')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [filterProductQuery, setFilterProductQuery] = useState('')

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  // Viewing detail modal & receiving state
  const [viewing, setViewing] = useState(null)
  const [receivingId, setReceivingId] = useState(null)

  // Toast / notification
  const [successToast, setSuccessToast] = useState(
    location.state?.created
      ? `¡Orden de compra registrada exitosamente para ${location.state?.supplierName || 'el proveedor'}!`
      : ''
  )

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [successToast])

  // Load backend data
  async function loadAll() {
    if (!purchasesService.hasCache?.()) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 12000)

    try {
      const [pu, su, pr] = await Promise.all([
        purchasesService.list().catch(() => []),
        suppliersService.list().catch(() => []),
        productsService.list().catch(() => [])
      ])
      setPurchases(pu || [])
      setSuppliers(su || [])
      setProducts(pr || [])
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Supplier & Product Lookups
  const getSupplier = (id) => suppliers.find(s => s.id === id)
  const supplierName = (id) => getSupplier(id)?.name || 'Proveedor no especificado'
  const productName = (id) => {
    const p = products.find(prod => prod.id === id)
    return p ? `${p.sku ? p.sku + ' — ' : ''}${p.name}` : id
  }

  // Filter Logic
  const filteredPurchases = useMemo(() => {
    return purchases.filter((p) => {
      // 1. Proveedor
      if (filterSupplier.trim()) {
        const q = filterSupplier.trim().toLowerCase()
        const sup = getSupplier(p.supplier_id)
        const name = (sup?.name || '').toLowerCase()
        const ruc = (sup?.ruc || '').toLowerCase()
        const contact = (sup?.contact_name || '').toLowerCase()
        if (!name.includes(q) && !ruc.includes(q) && !contact.includes(q)) {
          return false
        }
      }

      // 2. No. Orden
      if (filterOrderNum.trim()) {
        const q = filterOrderNum.trim().toLowerCase()
        const orderIdStr = String(p.id || '').toLowerCase()
        if (!orderIdStr.includes(q)) return false
      }

      // 3. Estado
      if (filterStatus !== 'TODOS') {
        if ((p.status || '').toLowerCase() !== filterStatus.toLowerCase()) {
          return false
        }
      }

      // 4. Fechas
      if (filterDateFrom) {
        const pDate = new Date(p.created_at).toISOString().slice(0, 10)
        if (pDate < filterDateFrom) return false
      }
      if (filterDateTo) {
        const pDate = new Date(p.created_at).toISOString().slice(0, 10)
        if (pDate > filterDateTo) return false
      }

      // 5. Búsqueda por Artículo (SKU o Nombre)
      if (filterProductQuery.trim()) {
        const q = filterProductQuery.trim().toLowerCase()
        const hasMatch = p.items?.some(it => {
          const prod = products.find(pr => pr.id === it.product_id)
          const pName = (prod?.name || '').toLowerCase()
          const pSku = (prod?.sku || '').toLowerCase()
          return pName.includes(q) || pSku.includes(q)
        })
        if (!hasMatch) return false
      }

      return true
    })
  }, [purchases, suppliers, products, filterSupplier, filterOrderNum, filterStatus, filterDateFrom, filterDateTo, filterProductQuery])

  // Reset filters
  const resetFilters = () => {
    setFilterSupplier('')
    setFilterOrderNum('')
    setFilterStatus('TODOS')
    setFilterDateFrom('')
    setFilterDateTo('')
    setFilterProductQuery('')
    setCurrentPage(1)
  }

  const hasActiveFilters = filterSupplier || filterOrderNum || filterStatus !== 'TODOS' || filterDateFrom || filterDateTo || filterProductQuery

  // Export to Excel / CSV
  const handleExportExcel = () => {
    const headers = ['N° Orden', 'Fecha y Hora', 'Proveedor', 'RUC Proveedor', 'Items', 'Moneda', 'Total Compra', 'Estado']
    const rows = filteredPurchases.map((p, idx) => {
      const sup = getSupplier(p.supplier_id)
      const total = purchasesService.purchaseTotal(p)
      const orderNum = p.id ? `OC-${String(p.id).slice(-6)}` : `OC-${String(idx + 1).padStart(4, '0')}`

      return [
        orderNum,
        formatDatePE(p.created_at),
        `"${(sup?.name || '—').replace(/"/g, '""')}"`,
        `"${sup?.ruc || '—'}"`,
        p.items?.length || 0,
        'S/',
        Number(total || 0).toFixed(2),
        p.status === 'recibido' ? 'Recibido' : 'Pendiente'
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `Compras_Relacion_Ordenes_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  // Mark pending order as received
  async function handleReceive(p) {
    if (!confirm('¿Confirmas la recepción de esta mercancía? Se ingresarán las unidades automáticamente al stock de tu inventario.')) {
      return
    }
    setReceivingId(p.id)
    try {
      await purchasesService.markReceived(p)
      await loadAll()
      setSuccessToast(`Orden #${String(p.id).slice(-4).toUpperCase()} recibida e ingresada al stock.`)
      if (viewing?.id === p.id) {
        setViewing(prev => ({ ...prev, status: 'recibido' }))
      }
    } catch (err) {
      alert(err.message || 'Error al marcar como recibido')
    } finally {
      setReceivingId(null)
    }
  }

  // Pagination Calculation
  const totalPages = Math.max(1, Math.ceil(filteredPurchases.length / pageSize))
  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredPurchases.slice(start, start + pageSize)
  }, [filteredPurchases, currentPage, pageSize])

  // KPIs
  const stats = useMemo(() => {
    const totalCount = filteredPurchases.length
    const totalSpent = filteredPurchases.reduce((acc, p) => acc + purchasesService.purchaseTotal(p), 0)
    const receivedOrders = filteredPurchases.filter(p => p.status === 'recibido')
    const receivedSpent = receivedOrders.reduce((acc, p) => acc + purchasesService.purchaseTotal(p), 0)
    const pendingOrders = filteredPurchases.filter(p => p.status === 'pendiente')
    const pendingSpent = pendingOrders.reduce((acc, p) => acc + purchasesService.purchaseTotal(p), 0)
    const uniqueSuppliers = new Set(filteredPurchases.map(p => p.supplier_id).filter(Boolean))

    return {
      totalCount,
      totalSpent,
      receivedCount: receivedOrders.length,
      receivedSpent,
      pendingCount: pendingOrders.length,
      pendingSpent,
      uniqueSuppliersCount: uniqueSuppliers.size
    }
  }, [filteredPurchases])

  return (
    <AppLayout title="Compras">
      <div className="module-page mx-auto pb-32 sm:pb-40">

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

        <ModuleHeader title="Compras" description="Revisa las órdenes y las entregas pendientes.">
          <div className="module-actions flex">
            {/* Excel Button */}
            <button
              onClick={handleExportExcel}
              className="module-button inline-flex"
              title="Exportar compras a Excel / CSV"
            >
              <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Exportar</span>
              <span className="sm:hidden">Excel</span>
            </button>

            {/* + Nueva Orden de Compra Button */}
            <button
              onClick={() => navigate('/compras/nueva')}
              className="module-button inline-flex module-primary"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>+ Nueva Compra</span>
            </button>
          </div>
        </ModuleHeader>

        <div className="db-metrics">
          <Metric loading={loading} icon={ShoppingBag} tone="teal" title="Compras"
            value={fmt(stats.totalSpent)} caption={`${stats.totalCount} órdenes`} />
          <Metric loading={loading} icon={PackageCheck} tone="blue" title="Recibidas"
            value={fmt(stats.receivedSpent)} caption={`${stats.receivedCount} órdenes recibidas`} />
          <Metric loading={loading} icon={Truck} tone="violet" title="Por recibir"
            value={fmt(stats.pendingSpent)} caption={`${stats.pendingCount} órdenes pendientes`} />
          <Metric loading={loading} icon={Building2} tone="amber" title="Proveedores"
            value={stats.uniqueSuppliersCount} caption={`${suppliers.length} registrados en total`} />
        </div>

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (CHART, DONUT, ACCIONES)
           ═════════════════════════════════════════════════════════ */}
        <div className="module-insights">
          <Trend title="Compras" records={filteredPurchases} amount={p => purchasesService.purchaseTotal(p)} format={fmt} />
          <Breakdown title="Recepción de órdenes" rows={[
            ['Recibidas', stats.receivedCount], ['Pendientes', stats.pendingCount],
            ['Otras', stats.totalCount - stats.receivedCount - stats.pendingCount]
          ]} />
          <QuickActions actions={[
            { icon: Truck, label: "Nueva compra", onClick: () => navigate('/compras/nueva') },
            { icon: Building2, label: "Nuevo proveedor", onClick: () => navigate('/proveedores/nuevo') },
            { icon: FileSpreadsheet, label: "Exportar compras", onClick: handleExportExcel },
            { icon: Package, label: "Movimientos", onClick: () => navigate('/movimientos') },
          ]} />
        </div>

        {/* ═════════════════════════════════════════════════════════
            3. FILTER PANEL & STATUS TABS
           ═════════════════════════════════════════════════════════ */}
        <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5">

          {/* Row 1: Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1">
                Proveedor / RUC
              </label>
              <input
                type="text"
                value={filterSupplier}
                onChange={(e) => { setFilterSupplier(e.target.value); setCurrentPage(1) }}
                placeholder="Ej. MR IMPORT, 2060..."
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-zinc-800 transition-all font-medium"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1 flex items-center gap-1">
                <Calendar size={12} className="text-slate-400" /> F. Inicial
              </label>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => { setFilterDateFrom(e.target.value); setCurrentPage(1) }}
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-teal-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1 flex items-center gap-1">
                <Calendar size={12} className="text-slate-400" /> F. Final
              </label>
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => { setFilterDateTo(e.target.value); setCurrentPage(1) }}
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-teal-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-300 mb-1">
                Buscar por Producto / SKU
              </label>
              <input
                type="text"
                value={filterProductQuery}
                onChange={(e) => { setFilterProductQuery(e.target.value); setCurrentPage(1) }}
                placeholder="SKU o nombre de artículo..."
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-teal-500"
              />
            </div>
          </div>

          {/* Row 2: Status Tab Pills & Clear Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-bold uppercase text-slate-400 dark:text-zinc-500 mr-1 shrink-0">
                Estado:
              </span>
              {[
                { id: 'TODOS', label: `Todas (${purchases.length})` },
                { id: 'recibido', label: `Recibidas (${stats.receivedCount})`, icon: CheckCircle2, color: 'text-emerald-500' },
                { id: 'pendiente', label: `Pendientes (${stats.pendingCount})`, icon: Clock, color: 'text-amber-500' }
              ].map((tab) => {
                const active = filterStatus === tab.id
                const TabIcon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => { setFilterStatus(tab.id); setCurrentPage(1) }}
                    className={`px-3 py-1.5 rounded-xl font-semibold transition-all whitespace-nowrap shrink-0 text-xs flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-teal-700 text-white shadow-xs font-bold'
                        : 'bg-slate-100/80 dark:bg-zinc-800/60 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-700/60'
                    }`}
                  >
                    {TabIcon && <TabIcon size={13} className={active ? 'text-white' : tab.color} />}
                    <span>{tab.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50/70 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Restablecer filtros"
                >
                  <RotateCcw size={12} />
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          </div>

        </div>

        {/* ═════════════════════════════════════════════════════════
            4. EXECUTIVE TABLE: REGISTRO DE ÓRDENES DE COMPRA
           ═════════════════════════════════════════════════════════ */}
        <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">

          {loading ? (
            <div className="p-16 flex flex-col items-center justify-center text-center">
              <div className="w-10 h-10 rounded-full border-2 border-teal-600 border-t-transparent animate-spin mb-3" />
              <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">Cargando órdenes de compra…</p>
            </div>
          ) : paginatedPurchases.length === 0 ? (
            <div className="p-12 text-center">
              <EmptyState
                icon={Truck}
                title="No se encontraron compras"
                description="No existen órdenes de compra registradas que coincidan con los filtros aplicados."
                action={
                  <button onClick={resetFilters} className="btn-secondary text-xs">
                    Restablecer filtros
                  </button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              {/* Vista Móvil: Tarjetas Táctiles (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-zinc-800">
                {paginatedPurchases.map((p, idx) => {
                  const isPending = p.status === 'pendiente'
                  const totalAmount = purchasesService.purchaseTotal(p)
                  const sup = getSupplier(p.supplier_id)
                  const orderNum = p.id ? `OC-${String(p.id).slice(-4)}` : `OC-${String(idx + 1).padStart(4, '0')}`

                  return (
                    <div
                      key={p.id || idx}
                      onClick={() => setViewing(p)}
                      className="p-3.5 space-y-2 active:bg-slate-50/80 dark:active:bg-zinc-800/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-teal-700 dark:text-teal-300">
                            {orderNum}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[10px] font-bold ${
                              isPending
                                ? 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-400'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-400'
                            }`}
                          >
                            {isPending ? 'Pendiente' : 'Recibido'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {formatDatePE(p.created_at)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-xs text-slate-900 dark:text-white uppercase truncate">
                            {sup?.name || supplierName(p.supplier_id)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {p.items?.length || 0} producto(s)
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                            S/ {fmtNumberOnly(totalAmount)}
                          </span>
                        </div>
                      </div>

                      {isPending && (
                        <div className="pt-1 flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={receivingId === p.id}
                            onClick={() => handleReceive(p)}
                            className="w-full py-1.5 px-3 rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                          >
                            <CheckCircle2 size={13} />
                            <span>{receivingId === p.id ? 'Recibiendo…' : 'Marcar como Recibido'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Vista Desktop: Tabla Tradicional (md+) */}
              <table className="hidden md:table w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-zinc-800/80 bg-slate-50/70 dark:bg-zinc-800/30 text-[11px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4 text-center w-28">N° Orden</th>
                    <th className="py-3.5 px-4 whitespace-nowrap min-w-[150px]">F. Emisión</th>
                    <th className="py-3.5 px-4 min-w-[180px]">Proveedor</th>
                    <th className="py-3.5 px-4 min-w-[160px]">Artículos</th>
                    <th className="py-3.5 px-3 text-center w-14">Moneda</th>
                    <th className="py-3.5 px-4 text-right font-mono">Total Compra</th>
                    <th className="py-3.5 px-4 text-center">Estado</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80 text-xs">
                  {paginatedPurchases.map((p, idx) => {
                    const isPending = p.status === 'pendiente'
                    const totalAmount = purchasesService.purchaseTotal(p)
                    const sup = getSupplier(p.supplier_id)
                    const orderNum = p.id ? `OC-${String(p.id).slice(-4)}` : `OC-${String(idx + 1).padStart(4, '0')}`

                    return (
                      <tr
                        key={p.id || idx}
                        onClick={() => setViewing(p)}
                        className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer group"
                      >
                        {/* N° Orden */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 group-hover:underline">
                            {orderNum}
                          </span>
                        </td>

                        {/* F. Emisión */}
                        <td className="py-3.5 px-4 text-slate-600 dark:text-zinc-300 font-mono whitespace-nowrap">
                          {formatDatePE(p.created_at)}
                        </td>

                        {/* Proveedor */}
                        <td className="py-3.5 px-4">
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white uppercase tracking-tight group-hover:text-teal-800 transition-colors">
                              {sup?.name || supplierName(p.supplier_id)}
                            </p>
                            {sup?.contact_name && (
                              <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                                Contacto: {sup.contact_name}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Artículos / Items */}
                        <td className="py-3.5 px-4 text-slate-700 dark:text-zinc-300">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            <Package size={14} className="text-slate-400 dark:text-zinc-500" />
                            {p.items?.length || 0} producto(s)
                          </span>
                        </td>

                        {/* Moneda */}
                        <td className="py-3.5 px-3 text-center font-bold text-slate-500 dark:text-zinc-400 font-mono">
                          S/
                        </td>

                        {/* Total */}
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-sm text-slate-900 dark:text-white whitespace-nowrap">
                          {fmtNumberOnly(totalAmount)}
                        </td>

                        {/* Estado */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              isPending
                                ? 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                            }`}
                          >
                            {isPending ? <Clock size={11} /> : <CheckCircle2 size={11} />}
                            <span>{isPending ? 'Pendiente' : 'Recibido'}</span>
                          </span>
                        </td>

                        {/* Acciones */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {isPending && (
                              <button
                                type="button"
                                disabled={receivingId === p.id}
                                onClick={() => handleReceive(p)}
                                title="Marcar como recibido e ingresar stock"
                                className="px-2.5 py-1 rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <CheckCircle2 size={13} />
                                <span>{receivingId === p.id ? 'Recibiendo…' : 'Recibir'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setViewing(p)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-blue-500/10 transition-colors"
                              title="Ver detalle de la orden"
                            >
                              <Eye size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════
              PAGINATION
             ═════════════════════════════════════════════════════════ */}
          <div className="p-4 bg-white dark:bg-[#141417] border-t border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
            <div>
              Mostrando{' '}
              <strong className="text-slate-900 dark:text-white">
                {filteredPurchases.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
              </strong>{' '}
              a{' '}
              <strong className="text-slate-900 dark:text-white">
                {Math.min(currentPage * pageSize, filteredPurchases.length)}
              </strong>{' '}
              de <strong className="text-slate-900 dark:text-white">{filteredPurchases.length}</strong> órdenes
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                title="Página anterior"
              >
                <ChevronLeft size={14} />
              </button>

              {Array.from({ length: totalPages }).slice(0, 10).map((_, i) => {
                const pageNum = i + 1
                const isActive = pageNum === currentPage
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {pageNum}
                  </button>
                )
              })}

              {totalPages > 10 && (
                <span className="px-1 text-slate-400">…</span>
              )}

              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                title="Página siguiente"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

        </div>

        {/* ═════════════════════════════════════════════════════════
            DETAIL MODAL FOR VIEWING PURCHASE ORDER
           ═════════════════════════════════════════════════════════ */}
        <Modal
          open={!!viewing}
          onClose={() => setViewing(null)}
          title={`Detalle de Orden de Compra ${viewing ? (viewing.id ? 'OC-' + String(viewing.id).slice(-4) : '') : ''}`}
          width="max-w-2xl"
        >
          {viewing && (
            <div className="space-y-5">
              {/* Supplier and Date info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    Proveedor
                  </p>
                  <p className="font-extrabold text-sm text-slate-900 dark:text-white mt-0.5">
                    {supplierName(viewing.supplier_id)}
                  </p>
                  {getSupplier(viewing.supplier_id)?.contact_name && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Contacto: {getSupplier(viewing.supplier_id)?.contact_name}
                    </p>
                  )}
                  {getSupplier(viewing.supplier_id)?.phone && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Tel: {getSupplier(viewing.supplier_id)?.phone}
                    </p>
                  )}
                </div>

                <div className="sm:text-right">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    Fecha y Hora
                  </p>
                  <p className="font-mono text-xs text-slate-700 dark:text-zinc-300 mt-0.5">
                    {formatDatePE(viewing.created_at)}
                  </p>
                  <div className="mt-2 sm:flex sm:justify-end">
                    <StatusBadge status={viewing.status} />
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="rounded-xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-800/60 text-[10.5px] uppercase font-bold text-slate-500 dark:text-zinc-400 border-b border-slate-200/80 dark:border-zinc-800">
                      <th className="py-2.5 px-3 text-left">Artículo / Producto</th>
                      <th className="py-2.5 px-3 text-center">Cant.</th>
                      <th className="py-2.5 px-3 text-right">Costo Unit.</th>
                      <th className="py-2.5 px-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {viewing.items?.map((it, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                          {productName(it.product_id)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold">
                          {it.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-zinc-300">
                          {fmt(it.unit_cost)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {fmt(it.unit_cost * it.quantity)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Grand Total & Action */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <div>
                  {viewing.status === 'pendiente' ? (
                    <button
                      type="button"
                      disabled={receivingId === viewing.id}
                      onClick={() => handleReceive(viewing)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <CheckCircle2 size={16} />
                      <span>{receivingId === viewing.id ? 'Recibiendo stock…' : 'Marcar como Recibido e Ingresar a Inventario'}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                      <ShieldCheck size={16} />
                      <span>Mercancía recibida e ingresada al inventario</span>
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <span className="text-[11px] font-bold uppercase text-slate-400 mr-2">Total Orden:</span>
                  <span className="text-xl font-bold font-mono text-teal-700 dark:text-teal-300">
                    {fmt(purchasesService.purchaseTotal(viewing))}
                  </span>
                </div>
              </div>
            </div>
          )}
        </Modal>

      </div>
    </AppLayout>
  )
}
