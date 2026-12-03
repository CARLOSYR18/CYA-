import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileText, Plus, Search, X, Eye, Pencil, Trash2, ArrowRightCircle,
  CheckCircle2, Clock, AlertTriangle, DollarSign, ArrowUpDown, Calendar,
  FileSpreadsheet, Check, Lock
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import CustomSelect from '../components/ui/CustomSelect'
import QuoteModal from '../components/QuoteModal'
import { quotesService } from '../services/quotesService'
import { productsService } from '../services/productsService'
import { companySettingsService } from '../services/companySettingsService'
import { useAuth } from '../context/AuthContext'
import { exportToExcel } from '../utils/exportToExcel'
import { getShiftStatus, getTodayDateStr } from '../lib/cashShift'

const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function Quotes() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [quotes, setQuotes] = useState(() => quotesService.getCached(user?.company_id) || [])
  const [products, setProducts] = useState(() => productsService.getCached(user?.company_id) || [])
  const [company, setCompany] = useState(() => companySettingsService.getCached(user?.company_id) || null)
  const [loading, setLoading] = useState(() => !quotesService.getCached(user?.company_id))

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL') // ALL | pendiente | convertida | vencida
  const [sortBy, setSortBy] = useState('recent')

  const [previewQuote, setPreviewQuote] = useState(null)
  const [convertTarget, setConvertTarget] = useState(null)
  const [convertPaymentMethod, setConvertPaymentMethod] = useState('efectivo')
  const [convertPaymentStatus, setConvertPaymentStatus] = useState('pagado')
  const [convertReceiptType, setConvertReceiptType] = useState('boleta')
  const [converting, setConverting] = useState(false)
  const [convertError, setConvertError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [toast, setToast] = useState('')

  const loadAll = async () => {
    setLoading(true)
    try {
      const [qList, pList, comp] = await Promise.all([
        quotesService.list().catch(() => []),
        productsService.list().catch(() => []),
        companySettingsService.get().catch(() => null),
      ])
      setQuotes(qList || [])
      setProducts(pList || [])
      if (comp) setCompany(comp)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const showToast = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3500)
  }

  const stats = useMemo(() => {
    const totalCount = quotes.length
    const converted = quotes.filter((q) => q.status === 'convertida')
    const expired = quotes.filter((q) => quotesService.isExpired(q))
    const activePending = quotes.filter((q) => q.status === 'pendiente' && !quotesService.isExpired(q))
    const totalAmount = quotes.reduce((s, q) => s + Number(q.total || 0), 0)
    const pendingAmount = activePending.reduce((s, q) => s + Number(q.total || 0), 0)
    const conversionRate = totalCount > 0 ? Math.round((converted.length / totalCount) * 100) : 0
    return {
      totalCount,
      pendingCount: activePending.length,
      convertedCount: converted.length,
      expiredCount: expired.length,
      totalAmount,
      pendingAmount,
      conversionRate,
    }
  }, [quotes])

  const filtered = useMemo(() => {
    let list = [...quotes]
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter((item) => {
        const code = (item.quote_number || '').toLowerCase()
        const client = (item.client_name || '').toLowerCase()
        const doc = (item.client_document || '').toLowerCase()
        return code.includes(q) || client.includes(q) || doc.includes(q)
      })
    }

    if (statusFilter === 'pendiente') {
      list = list.filter((item) => item.status === 'pendiente' && !quotesService.isExpired(item))
    } else if (statusFilter === 'convertida') {
      list = list.filter((item) => item.status === 'convertida')
    } else if (statusFilter === 'vencida') {
      list = list.filter((item) => quotesService.isExpired(item) || item.status === 'rechazada')
    }

    list.sort((a, b) => {
      if (sortBy === 'highest') return Number(b.total || 0) - Number(a.total || 0)
      if (sortBy === 'lowest') return Number(a.total || 0) - Number(b.total || 0)
      return new Date(b.created_at || 0) - new Date(a.created_at || 0)
    })

    return list
  }, [quotes, search, statusFilter, sortBy])

  const handleOpenConvert = (quote) => {
    setConvertError('')
    setConvertPaymentMethod('efectivo')
    setConvertPaymentStatus('pagado')
    setConvertReceiptType(quote.client_document?.length === 11 ? 'factura' : 'boleta')
    setConvertTarget(quote)
  }

  const handleConfirmConvert = async () => {
    if (!convertTarget || converting) return
    if (getShiftStatus(getTodayDateStr()).isClosed) {
      setConvertError('El turno de caja de hoy está cerrado. Abre un nuevo turno en Ventas antes de convertir la cotización.')
      return
    }
    setConverting(true)
    setConvertError('')
    try {
      await quotesService.convertToSale(convertTarget, {
        paymentMethod: convertPaymentMethod,
        paymentStatus: convertPaymentStatus,
        receiptType: convertReceiptType,
        userId: user?.id || null,
      })
      setConvertTarget(null)
      await loadAll()
      showToast(`Cotización ${convertTarget.quote_number || ''} convertida a venta exitosamente`)
    } catch (err) {
      setConvertError(err.message || 'No se pudo convertir la cotización a venta.')
    } finally {
      setConverting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await quotesService.remove(deleteTarget.id)
      setDeleteTarget(null)
      await loadAll()
      showToast('Cotización eliminada')
    } catch (err) {
      console.error(err)
    }
  }

  const handleExport = () => {
    const rows = filtered.map((q) => ({
      'N° Cotización': q.quote_number || `COT-${String(q.id).slice(-6).toUpperCase()}`,
      'Fecha': q.created_at ? new Date(q.created_at).toLocaleDateString('es-PE') : '',
      'Vigencia': q.valid_until || '',
      'Cliente': q.client_name || 'Cliente Particular',
      'DNI/RUC': q.client_document || '',
      'Estado': quotesService.isExpired(q) ? 'Vencida' : (q.status || 'pendiente'),
      'Total S/': Number(q.total || 0).toFixed(2),
    }))
    exportToExcel(rows, 'cotizaciones-erp')
  }

  const renderStatusBadge = (q) => {
    if (q.status === 'convertida') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
          <CheckCircle2 size={10} /> Convertida
        </span>
      )
    }
    if (quotesService.isExpired(q)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50">
          <AlertTriangle size={10} /> Vencida
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
        <Clock size={10} /> Pendiente
      </span>
    )
  }

  return (
    <AppLayout title="Cotizaciones & Proformas">
      <div className="space-y-5 max-w-[1440px] mx-auto pb-16 animate-fade-in">

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 dark:bg-zinc-800 text-white text-xs font-bold px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 border border-slate-700 animate-slide-up">
            <Check size={15} className="text-emerald-400" />
            <span>{toast}</span>
          </div>
        )}

        {/* 0. Header */}
        <div className="space-y-2">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
            <span>MÓDULO COMERCIAL</span>
            <span>/</span>
            <span className="text-[#1A5BE8] dark:text-blue-400">COTIZACIONES &amp; PROFORMAS</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Cotizaciones &amp; Proformas
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#1A5BE8] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900/40">
                  {stats.totalCount} PROFORMAS
                </span>
              </div>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Emite presupuestos sin descontar stock, envíalos por WhatsApp/PDF y conviértelos a venta con un clic.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExport}
                className="hidden sm:flex px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-semibold items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <FileSpreadsheet size={14} className="text-emerald-600" />
                <span>Exportar Excel</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/cotizaciones/nueva')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1A5BE8] to-[#1342B2] hover:from-[#1650D1] hover:to-[#0F3696] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-blue-600/25 cursor-pointer transition-all active:scale-95"
              >
                <Plus size={15} strokeWidth={2.5} />
                <span>Nueva Cotización</span>
              </button>
            </div>
          </div>
        </div>

        {/* 1. 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-3 sm:p-4 shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] truncate flex-1">TOTAL COTIZADO</span>
              <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#1A5BE8] dark:bg-blue-950/40 dark:text-blue-300 shrink-0">PROFORMAS</span>
            </div>
            <div className="text-[15.5px] sm:text-2xl font-bold font-mono text-slate-900 dark:text-white truncate">{loading ? '…' : fmt(stats.totalAmount)}</div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 mt-1.5 truncate">{stats.totalCount} documentos emitidos</p>
          </div>

          <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-3 sm:p-4 shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] truncate flex-1">VIGENTES</span>
              <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 shrink-0">POR CERRAR</span>
            </div>
            <div className="text-lg sm:text-2xl font-bold font-mono text-amber-600 dark:text-amber-400 truncate">{loading ? '…' : stats.pendingCount}</div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 mt-1.5 truncate">{fmt(stats.pendingAmount)} potencial</p>
          </div>

          <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-3 sm:p-4 shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] truncate flex-1">CONVERTIDAS</span>
              <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 shrink-0">VENTAS</span>
            </div>
            <div className="text-lg sm:text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">{loading ? '…' : stats.convertedCount}</div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 mt-1.5 truncate">Tasa cierre: {stats.conversionRate}%</p>
          </div>

          <div className="bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800 p-3 sm:p-4 shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider text-[10px] sm:text-[11px] truncate flex-1">VENCIDAS</span>
              <span className="text-[9px] sm:text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 shrink-0">EXPIRADAS</span>
            </div>
            <div className="text-lg sm:text-2xl font-bold font-mono text-rose-600 dark:text-rose-400 truncate">{loading ? '…' : stats.expiredCount}</div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 mt-1.5 truncate">Sin descuento de stock</p>
          </div>
        </div>

        {/* 2. Toolbar */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-3 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por N° COT, cliente o DNI/RUC…"
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-800/60 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-zinc-800 rounded-xl border border-slate-200/80 dark:border-zinc-700 text-xs font-semibold overflow-x-auto max-w-full">
                {[
                  { id: 'ALL', label: 'Todas' },
                  { id: 'pendiente', label: 'Vigentes' },
                  { id: 'convertida', label: 'Convertidas' },
                  { id: 'vencida', label: 'Vencidas' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-white dark:bg-zinc-900 text-[#1A5BE8] dark:text-blue-400 shadow-xs font-bold'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="w-[160px] shrink-0">
                <CustomSelect
                  compact
                  align="right"
                  icon={ArrowUpDown}
                  searchable={false}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  options={[
                    { value: 'recent', label: 'Más recientes' },
                    { value: 'highest', label: 'Mayor monto' },
                    { value: 'lowest', label: 'Menor monto' },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* 3. Listado */}
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Cargando cotizaciones…</div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Sin cotizaciones registradas"
              description="Crea tu primera proforma para enviarla por WhatsApp o PDF sin descontar inventario."
              action={
                <button
                  onClick={() => navigate('/cotizaciones/nueva')}
                  className="px-4 py-2 rounded-xl bg-[#1A5BE8] text-white text-xs font-bold cursor-pointer"
                >
                  + Nueva Cotización
                </button>
              }
            />
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden space-y-2.5">
                {filtered.map((q) => (
                  <div key={q.id} className="p-3.5 rounded-xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-900/50 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#1A5BE8] dark:text-blue-400">
                            {q.quote_number || `COT-${String(q.id).slice(-6).toUpperCase()}`}
                          </span>
                          {renderStatusBadge(q)}
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate mt-1">
                          {q.client_name || 'Cliente Particular'}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {q.items?.length || 0} ítem(s) · Vigencia: {q.valid_until || '—'}
                        </p>
                      </div>
                      <span className="font-mono font-black text-sm text-slate-900 dark:text-white shrink-0">
                        {fmt(q.total)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200/60 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setPreviewQuote(q)}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 flex items-center gap-1"
                      >
                        <Eye size={13} /> Proforma
                      </button>

                      <div className="flex items-center gap-1">
                        {q.status !== 'convertida' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenConvert(q)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#1A5BE8] text-white text-xs font-bold flex items-center gap-1"
                            >
                              <ArrowRightCircle size={13} /> Vender
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/cotizaciones/editar/${q.id}`)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600"
                            >
                              <Pencil size={14} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(q)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                      <th className="py-3 px-4">N° Proforma</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Ítems</th>
                      <th className="py-3 px-4">Vigencia</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80 text-xs">
                    {filtered.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#1A5BE8] dark:text-blue-400">
                          {q.quote_number || `COT-${String(q.id).slice(-6).toUpperCase()}`}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-900 dark:text-white">{q.client_name || 'Cliente Particular'}</p>
                          {q.client_document && <p className="text-[11px] font-mono text-slate-400">{q.client_document}</p>}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-zinc-300 font-medium">
                          {q.items?.length || 0} prod.
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-500 dark:text-zinc-400">
                          {q.valid_until || '—'}
                        </td>
                        <td className="py-3.5 px-4">{renderStatusBadge(q)}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 dark:text-white">
                          {fmt(q.total)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewQuote(q)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-semibold flex items-center gap-1 cursor-pointer"
                              title="Ver Proforma / PDF / WhatsApp"
                            >
                              <Eye size={13} /> Ver
                            </button>
                            {q.status !== 'convertida' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenConvert(q)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#1A5BE8] hover:bg-[#1342B2] text-white font-bold flex items-center gap-1 cursor-pointer"
                                  title="Convertir en Venta real y descontar stock"
                                >
                                  <ArrowRightCircle size={13} /> Convertir a Venta
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/cotizaciones/editar/${q.id}`)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer"
                                  title="Editar cotización"
                                >
                                  <Pencil size={14} />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(q)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              title="Eliminar cotización"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Proforma */}
      <QuoteModal
        open={Boolean(previewQuote)}
        onClose={() => setPreviewQuote(null)}
        quote={previewQuote}
        products={products}
        company={company}
        onConvert={handleOpenConvert}
      />

      {/* Modal Convertir a Venta */}
      <Modal
        open={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        title={`Convertir ${convertTarget?.quote_number || 'Cotización'} a Venta`}
        width="max-w-md"
      >
        {convertTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-zinc-200">{convertTarget.client_name || 'Cliente Particular'}</p>
                <p className="text-[11px] text-slate-500">{convertTarget.items?.length || 0} productos · Descontará stock en Kardex</p>
              </div>
              <span className="font-mono font-black text-base text-[#1A5BE8] dark:text-blue-400">{fmt(convertTarget.total)}</span>
            </div>

            {convertError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                <Lock size={14} className="shrink-0" />
                <span>{convertError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">Tipo de Comprobante</label>
              <CustomSelect
                searchable={false}
                value={convertReceiptType}
                onChange={(e) => setConvertReceiptType(e.target.value)}
                options={[
                  { value: 'boleta', label: 'Boleta de Venta (B001)' },
                  { value: 'factura', label: 'Factura Electrónica (F001)' },
                  { value: 'nota', label: 'Nota de Venta (NV01)' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">Condición de Pago</label>
              <CustomSelect
                searchable={false}
                value={convertPaymentStatus}
                onChange={(e) => setConvertPaymentStatus(e.target.value)}
                options={[
                  { value: 'pagado', label: 'Al Contado (Pagado)' },
                  { value: 'pendiente', label: 'A Crédito (Pendiente de cobro)' },
                ]}
              />
            </div>

            {convertPaymentStatus === 'pagado' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">Medio de Pago</label>
                <CustomSelect
                  searchable={false}
                  value={convertPaymentMethod}
                  onChange={(e) => setConvertPaymentMethod(e.target.value)}
                  options={[
                    { value: 'efectivo', label: 'Efectivo' },
                    { value: 'yape', label: 'Yape' },
                    { value: 'plin', label: 'Plin' },
                    { value: 'transferencia', label: 'Transferencia Bancaria' },
                    { value: 'tarjeta', label: 'Tarjeta / POS' },
                  ]}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={converting}
                onClick={handleConfirmConvert}
                className="px-4 py-2 rounded-xl bg-[#1A5BE8] hover:bg-[#1342B2] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowRightCircle size={14} />
                <span>{converting ? 'Convirtiendo…' : 'Emitir Venta Oficial'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Eliminar */}
      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Eliminar Cotización" width="max-w-sm">
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-zinc-300">
            ¿Seguro que deseas eliminar la cotización <strong>{deleteTarget?.quote_number}</strong>? Esta acción no afecta el stock.
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer">
              Cancelar
            </button>
            <button onClick={handleDelete} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">
              Eliminar
            </button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  )
}
