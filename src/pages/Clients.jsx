import {
  Wallet, Award, Users, Phone, ChevronRight, Search, X, ArrowUpDown, List, LayoutGrid, Receipt,
  Plus, Pencil, Trash2, Eye, Crown, FileSpreadsheet, RefreshCw, ChevronLeft, ShieldAlert,
  MessageCircle, UserCheck, UserPlus, MapPin, Mail, FileText, ShoppingCart, CheckCircle2
} from 'lucide-react'
import ModuleHeader from '../components/ui/ModuleHeader'
import Metric from '../components/ui/Metric'
import { Breakdown, Trend, QuickActions } from '../components/ui/ModuleInsights'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import CustomSelect from '../components/ui/CustomSelect'
import { getClientsHistory } from '../lib/clientHistory'
import { clientsService } from '../services/clientsService'

const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const dateStr = (iso) =>
  iso ? new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

const AVATAR_PALETTE = [
  { bg: 'from-teal-600 to-teal-700', text: 'text-white' },
  { bg: 'from-emerald-600 to-teal-700', text: 'text-white' },
  { bg: 'from-violet-600 to-purple-700', text: 'text-white' },
  { bg: 'from-amber-500 to-orange-600', text: 'text-white' },
  { bg: 'from-rose-500 to-pink-600', text: 'text-white' },
  { bg: 'from-cyan-600 to-teal-600', text: 'text-white' },
]

const cleanPhone = (phone = '') => phone.replace(/\D/g, '')

const getWhatsAppUrl = (phone, name) => {
  if (!phone) return null
  const cleaned = cleanPhone(phone)
  if (!cleaned) return null
  const fullNumber = cleaned.length === 9 ? `51${cleaned}` : cleaned
  const text = encodeURIComponent(`Hola ${name}, te saludamos de CYA Store. ¿En qué podemos ayudarte hoy?`)
  return `https://wa.me/${fullNumber}?text=${text}`
}

export default function Clients() {
  const navigate = useNavigate()
  const location = useLocation()
  const [clients, setClients] = useState(() => clientsService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !clientsService.hasCache?.())
  const [successToast, setSuccessToast] = useState('')

  // Watch for state passed from NewClient page
  useEffect(() => {
    if (location.state?.created && location.state?.clientName) {
      const action = location.state.isEditing ? 'actualizado' : 'registrado'
      setSuccessToast(`¡Cliente "${location.state.clientName}" ${action} con éxito en la cartera!`)
      window.history.replaceState({}, document.title)
      loadAll()
    }
  }, [location.state])

  // Selection & Details (Expediente Dossier)
  const [selected, setSelected] = useState(null)

  // Filters & Views
  const [search, setSearch] = useState('')
  const [segmentFilter, setSegmentFilter] = useState('ALL') // 'ALL' | 'VIP' | 'RECURRING' | 'NEW' | 'LEAD'
  const [sortBy, setSortBy] = useState('spent') // 'spent' | 'sales' | 'recent' | 'name'
  const [viewMode, setViewMode] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) return 'grid'
    return 'table'
  })

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  async function loadAll() {
    if (!clientsService.hasCache?.()) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 12000)

    try {
      const data = await getClientsHistory().catch(() => [])
      setClients(data.map(client => {
        const valid = client.sales.filter(s => s.status !== 'anulado')
        return {
          ...client,
          salesCount: valid.length,
          totalSpent: valid.reduce((sum, s) => sum + (Number(s.total) || 0), 0)
        }
      }))
    } catch (e) {
      console.error(e)
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // Auto-switch to card view on mobile, table on desktop
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const handleChange = (e) => {
      setViewMode(e.matches ? 'grid' : 'table')
    }
    if (mq.matches) setViewMode('grid')
    mq.addEventListener('change', handleChange)
    return () => mq.removeEventListener('change', handleChange)
  }, [])

  /* ─── Metrics Calculation ─── */
  const stats = useMemo(() => {
    const totalClients = clients.length
    const totalSpentAll = clients.reduce((acc, c) => acc + (Number(c.totalSpent) || 0), 0)
    const avgTicket = totalClients > 0 ? totalSpentAll / totalClients : 0
    const recurringClients = clients.filter((c) => (c.salesCount || 0) > 1).length
    const newClients = clients.filter((c) => (c.salesCount || 0) === 1).length
    const leadClients = clients.filter((c) => (c.salesCount || 0) === 0).length
    const vipClients = clients.filter(
      (c) => (Number(c.totalSpent) || 0) >= 300 || (c.salesCount || 0) >= 3
    ).length
    const topClient = [...clients].sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0))[0]

    return {
      totalClients,
      totalSpentAll,
      avgTicket,
      recurringClients,
      newClients,
      leadClients,
      vipClients,
      topClient
    }
  }, [clients])

  /* ─── Filtered & Sorted Clients ─── */
  const filtered = useMemo(() => {
    let result = [...clients]

    const q = search.trim().toLowerCase()
    if (q) {
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone && c.phone.toLowerCase().includes(q)) ||
          ((c.ruc || c.document_number) && (c.ruc || c.document_number).toLowerCase().includes(q)) ||
          (c.email && c.email.toLowerCase().includes(q))
      )
    }

    if (segmentFilter === 'VIP') {
      result = result.filter((c) => (Number(c.totalSpent) || 0) >= 300 || (c.salesCount || 0) >= 3)
    } else if (segmentFilter === 'RECURRING') {
      result = result.filter((c) => (c.salesCount || 0) > 1)
    } else if (segmentFilter === 'NEW') {
      result = result.filter((c) => (c.salesCount || 0) === 1)
    } else if (segmentFilter === 'LEAD') {
      result = result.filter((c) => (c.salesCount || 0) === 0)
    }

    if (sortBy === 'spent') {
      result.sort((a, b) => (Number(b.totalSpent) || 0) - (Number(a.totalSpent) || 0))
    } else if (sortBy === 'sales') {
      result.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0))
    } else if (sortBy === 'recent') {
      result.sort((a, b) => new Date(b.lastPurchase || 0) - new Date(a.lastPurchase || 0))
    } else if (sortBy === 'name') {
      result.sort((a, b) => a.name.localeCompare(b.name))
    }

    return result
  }, [clients, search, segmentFilter, sortBy])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, segmentFilter, sortBy, pageSize])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const paginatedClients = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, currentPage, pageSize])

  const handleResetFilters = () => {
    setSearch('')
    setSegmentFilter('ALL')
    setSortBy('spent')
  }

  const hasActiveFilters = search || segmentFilter !== 'ALL' || sortBy !== 'spent'

  const handleExportExcel = () => {
    const headers = [
      'Nombre Completo',
      'Teléfono / WhatsApp',
      'DNI / RUC',
      'Email',
      'Dirección',
      'Segmento',
      'Total Compras',
      'Total Invertido (S/)',
      'Ticket Promedio (S/)',
      'Última Compra'
    ]

    const rows = filtered.map((c) => {
      const isVip = (Number(c.totalSpent) || 0) >= 300 || (c.salesCount || 0) >= 3
      const segment = isVip
        ? 'VIP'
        : (c.salesCount || 0) > 1
        ? 'Recurrente'
        : (c.salesCount || 0) === 1
        ? 'Nuevo'
        : 'Prospecto'
      const avg = (c.salesCount || 0) > 0 ? (Number(c.totalSpent) / c.salesCount).toFixed(2) : '0.00'
      const lastDate = c.lastPurchase ? new Date(c.lastPurchase).toLocaleDateString('es-PE') : 'Sin compras'

      return [
        `"${(c.name || '').replace(/"/g, '""')}"`,
        `"${c.phone || ''}"`,
        `"${c.ruc || c.document_number || ''}"`,
        `"${c.email || ''}"`,
        `"${(c.address || '').replace(/"/g, '""')}"`,
        segment,
        c.salesCount || 0,
        (Number(c.totalSpent) || 0).toFixed(2),
        avg,
        lastDate
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cartera-clientes-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const openCreate = () => {
    navigate('/clientes/nuevo')
  }

  const openEdit = (client, e) => {
    e?.stopPropagation()
    navigate(`/clientes/editar/${client.id}`)
  }

  const handleDeleteClient = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    try {
      await clientsService.remove(confirmDelete.id)
      setSuccessToast(`Cliente "${confirmDelete.name}" eliminado de la cartera.`)
      setConfirmDelete(null)
      if (selected?.id === confirmDelete.id) setSelected(null)
      loadAll()
    } catch (err) {
      console.error(err)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppLayout title="Clientes">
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

        <ModuleHeader title="Clientes" description="Consulta la cartera y el historial de compras.">
          <div className="module-actions flex">
            {/* Excel Button */}
            <button
              onClick={handleExportExcel}
              className="module-button hidden sm:inline-flex"
              title="Exportar cartera a Excel / CSV"
            >
              <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span>Exportar</span>
            </button>

            {/* + Nuevo Cliente Primary Button */}
            <button
              onClick={openCreate}
              className="module-button inline-flex module-primary"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Registrar Cliente</span>
            </button>
          </div>
        </ModuleHeader>

        <div className="db-metrics">
          <Metric loading={loading} icon={Users} tone="teal" title="Clientes"
            value={stats.totalClients} caption={`${stats.recurringClients} recurrentes`} />
          <Metric loading={loading} icon={Receipt} tone="blue" title="Facturación"
            value={fmt(stats.totalSpentAll)} caption="Ventas sin anulaciones" />
          <Metric loading={loading} icon={Wallet} tone="violet" title="Promedio por cliente"
            value={fmt(stats.avgTicket)} caption={`${stats.leadClients} sin compras`} />
          <Metric loading={loading} icon={Award} tone="amber" title="Principal cliente"
            value={stats.topClient?.totalSpent ? stats.topClient.name : 'Sin compras'} caption={`${fmt(stats.topClient?.totalSpent)} · ${stats.topClient?.salesCount || 0} compras`} />
        </div>

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (CHART, DONUT, ACCIONES)
           ═════════════════════════════════════════════════════════ */}
        <div className="module-insights">
          <Trend title="Compras de clientes" records={clients.flatMap(c => c.sales || []).filter(s => s.status !== 'anulado')} amount={s => s.total} format={fmt} />
          <Breakdown title="Frecuencia de compra" rows={[
            ['Recurrentes', stats.recurringClients], ['Una compra', stats.newClients], ['Sin compras', stats.leadClients]
          ]} />
          <QuickActions actions={[
            { icon: UserPlus, label: "Nuevo cliente", onClick: openCreate },
            { icon: ShoppingCart, label: "Nueva venta", onClick: () => navigate('/ventas/nueva') },
            { icon: FileSpreadsheet, label: "Exportar clientes", onClick: handleExportExcel },
            { icon: Receipt, label: "Ver ventas", onClick: () => navigate('/ventas') },
          ]} />
        </div>

        {/* ═════════════════════════════════════════════════════════
            3. CRM SEARCH, FILTER & SEGMENTATION BAR
           ═════════════════════════════════════════════════════════ */}
        <div className="module-surface bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3.5 shadow-xs space-y-3">

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 w-full">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 rounded-lg pl-9 pr-8 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-800 focus:border-teal-700 transition-colors outline-none"
                placeholder="Buscar cliente por nombre, teléfono, DNI o RUC..."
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

            {/* Sort & View Mode Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Sort Selector */}
              <div className="w-[165px] shrink-0">
                <CustomSelect
                  compact
                  icon={ArrowUpDown}
                  searchable={false}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  options={[
                    { value: 'spent', label: 'Mayor inversión' },
                    { value: 'sales', label: 'Más compras' },
                    { value: 'recent', label: 'Más reciente' },
                    { value: 'name', label: 'Nombre A-Z' }
                  ]}
                />
              </div>

              {/* View Mode Toggle */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-zinc-800 rounded-lg border border-slate-200/80 dark:border-zinc-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista en tarjetas"
                  className={`p-1.5 rounded-md transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-zinc-700 text-teal-700 dark:text-teal-300 shadow-xs font-semibold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Vista en tabla"
                  className={`p-1.5 rounded-md transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-zinc-700 text-teal-700 dark:text-teal-300 shadow-xs font-semibold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <List size={14} />
                </button>
              </div>

              {/* Clear filters if active */}
              {hasActiveFilters && (
                <button
                  onClick={handleResetFilters}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/40 bg-rose-50/70 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-100 transition-colors flex items-center gap-1 cursor-pointer"
                  title="Restablecer filtros"
                >
                  <RefreshCw size={12} />
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          </div>

          {/* Segment Pills Row */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-slate-100 dark:border-zinc-800 -mx-1 px-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 mr-1 shrink-0">
              Segmento:
            </span>

            {[
              { id: 'ALL', label: `Todos (${clients.length})` },
              { id: 'VIP', label: `VIP (${stats.vipClients})`, icon: Crown, color: 'text-amber-500' },
              { id: 'RECURRING', label: `Recurrentes (${stats.recurringClients})`, icon: UserCheck, color: 'text-blue-500' },
              { id: 'NEW', label: `Nuevos (${stats.newClients})`, icon: UserPlus, color: 'text-emerald-500' },
              { id: 'LEAD', label: `Prospectos (${stats.leadClients})` }
            ].map((tab) => {
              const active = segmentFilter === tab.id
              const TabIcon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => setSegmentFilter(tab.id)}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap shrink-0 text-xs flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white shadow-xs font-bold'
                      : 'bg-slate-100/80 dark:bg-zinc-800/60 text-slate-600 dark:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-700/60'
                  }`}
                >
                  {TabIcon && <TabIcon size={12} className={active ? 'text-white' : tab.color} />}
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

        </div>

        {/* ═════════════════════════════════════════════════════════
            4. CLIENTS DIRECTORY: EXECUTIVE TABLE OR CARDS
           ═════════════════════════════════════════════════════════ */}
        {loading ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-16 flex flex-col items-center justify-center text-center shadow-xs">
            <div className="w-10 h-10 rounded-full border-2 border-teal-600 border-t-transparent animate-spin mb-3" />
            <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">Cargando directorio de clientes…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-8 shadow-xs">
            <EmptyState
              icon={Users}
              title="Sin clientes encontrados"
              description={
                hasActiveFilters
                  ? 'No se encontraron clientes que coincidan con los criterios de búsqueda o filtros.'
                  : 'Empieza registrando a tus primeros clientes para dar seguimiento a sus compras y fidelizarlos.'
              }
              action={
                hasActiveFilters ? (
                  <button onClick={handleResetFilters} className="btn-secondary text-xs">
                    Restablecer filtros
                  </button>
                ) : (
                  <button onClick={openCreate} className="btn-primary text-xs">
                    <Plus size={15} /> Registrar Cliente
                  </button>
                )
              }
            />
          </div>
        ) : viewMode === 'grid' ? (
          /* ─── GRID CARDS VIEW ─── */
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedClients.map((c, idx) => {
                const avatar = AVATAR_PALETTE[idx % AVATAR_PALETTE.length]
                const isVip = (Number(c.totalSpent) || 0) >= 300 || (c.salesCount || 0) >= 3
                const isRecurring = (c.salesCount || 0) > 1 && !isVip
                const isNew = (c.salesCount || 0) === 1
                const waUrl = getWhatsAppUrl(c.phone, c.name)

                return (
                  <div
                    key={c.id}
                    onClick={() => setSelected(c)}
                    className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-slate-300 dark:hover:border-zinc-700 transition-all cursor-pointer flex flex-col justify-between group"
                  >
                    <div>
                      {/* Top row: Avatar, Name & Segment Badge */}
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-11 h-11 rounded-full bg-gradient-to-br ${avatar.bg} ${avatar.text} flex items-center justify-center font-bold text-sm shadow-xs shrink-0 group-hover:scale-105 transition-transform`}
                          >
                            {getInitials(c.name)}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-slate-900 dark:text-white text-base leading-snug truncate group-hover:text-teal-600 dark:group-hover:text-blue-400 transition-colors">
                              {c.name}
                            </h4>
                            {c.phone ? (
                              <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                                <Phone size={11} className="text-slate-400 shrink-0" />
                                <span className="font-mono">{c.phone}</span>
                              </p>
                            ) : (
                              <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">
                                Sin teléfono registrado
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Segment Badge */}
                        <div className="shrink-0">
                          {isVip ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-300/80 dark:border-amber-500/30">
                              <Crown size={12} /> VIP
                            </span>
                          ) : isRecurring ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-blue-500/10 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-blue-500/20">
                              Recurrente
                            </span>
                          ) : isNew ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
                              Nuevo
                            </span>
                          ) : (
                            <span className="text-[10.5px] font-medium text-slate-400 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800">
                              Prospecto
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Financial Summary */}
                      <div className="my-3.5 py-3 px-3.5 rounded-xl bg-slate-50/80 dark:bg-zinc-800/40 border border-slate-100 dark:border-zinc-800">
                        <div className="flex items-baseline justify-between">
                          <span className="text-xs font-medium text-slate-400 dark:text-zinc-400">
                            Inversión Acumulada
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white text-base">
                            {fmt(c.totalSpent)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400 mt-2 pt-2 border-t border-slate-200/50 dark:border-zinc-700/50">
                          <span>{c.salesCount || 0} {c.salesCount === 1 ? 'compra' : 'compras'}</span>
                          <span>Última vez: {dateStr(c.lastPurchase)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200/70 dark:border-emerald-500/20 transition-colors"
                            title="Conversar por WhatsApp"
                          >
                            <MessageCircle size={15} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => openEdit(c, e)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-blue-500/10 transition-colors"
                          title="Editar datos del cliente"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setConfirmDelete(c)
                          }}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          title="Eliminar cliente"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelected(c)}
                        className="text-xs font-bold text-teal-600 dark:text-teal-300 hover:underline flex items-center gap-1 group-hover:translate-x-0.5 transition-transform"
                      >
                        <span>Ver Expediente</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>

                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          /* ─── EXECUTIVE TABLE VIEW ─── */
          <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            {/* Mobile Card List (md:hidden) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-zinc-800 p-3 space-y-3">
              {paginatedClients.map((c, idx) => {
                const avatar = AVATAR_PALETTE[idx % AVATAR_PALETTE.length]
                const waUrl = getWhatsAppUrl(c.phone, c.name)

                return (
                  <div key={c.id} onClick={() => setSelected(c)} className="pt-3 first:pt-0 space-y-2 cursor-pointer">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${avatar.bg} ${avatar.text} flex items-center justify-center font-bold text-xs shrink-0 shadow-xs`}>
                          {getInitials(c.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white text-xs truncate">
                            {c.name}
                          </p>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {c.phone || (c.ruc || c.document_number ? `Doc: ${c.ruc || c.document_number}` : 'Sin teléfono')}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-xs text-slate-900 dark:text-white shrink-0">
                        {fmt(c.totalSpent)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 pt-1 border-t border-slate-50 dark:border-zinc-850">
                      <span>{c.salesCount || 0} compras</span>
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {waUrl && (
                          <a href={waUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-medium flex items-center gap-1">
                            <MessageCircle size={12} /> WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelected(c)}
                          className="text-teal-700 font-semibold text-[11px]"
                        >
                          Ver ficha →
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
                  <tr className="border-b border-slate-100 dark:border-zinc-800/80 bg-slate-50/70 dark:bg-zinc-800/30 text-[11px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Cliente</th>
                    <th className="py-3.5 px-4">Contacto</th>
                    <th className="py-3.5 px-4 text-center">Segmento</th>
                    <th className="py-3.5 px-4 text-center">Órdenes</th>
                    <th className="py-3.5 px-4 text-right">Inversión Total</th>
                    <th className="py-3.5 px-4 text-right">Ticket Promedio</th>
                    <th className="py-3.5 px-4 text-right">Última Compra</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80 text-xs">
                  {paginatedClients.map((c, idx) => {
                    const avatar = AVATAR_PALETTE[idx % AVATAR_PALETTE.length]
                    const isVip = (Number(c.totalSpent) || 0) >= 300 || (c.salesCount || 0) >= 3
                    const isRecurring = (c.salesCount || 0) > 1 && !isVip
                    const isNew = (c.salesCount || 0) === 1
                    const waUrl = getWhatsAppUrl(c.phone, c.name)
                    const avgTicket = (c.salesCount || 0) > 0 ? (Number(c.totalSpent) || 0) / c.salesCount : 0

                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelected(c)}
                        className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer group"
                      >
                        {/* 1. Cliente */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl bg-gradient-to-br ${avatar.bg} ${avatar.text} flex items-center justify-center font-bold text-xs shrink-0 font-display shadow-xs`}
                            >
                              {getInitials(c.name)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white text-sm group-hover:text-teal-600 dark:group-hover:text-blue-400 transition-colors">
                                {c.name}
                              </p>
                              <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                                {(c.ruc || c.document_number) ? `Doc: ${c.ruc || c.document_number}` : 'Cliente Registrado'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 2. Contacto */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {c.phone ? (
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-slate-700 dark:text-zinc-300 font-medium">
                                {c.phone}
                              </span>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="p-1 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 transition-colors"
                                  title="Abrir WhatsApp"
                                >
                                  <MessageCircle size={13} />
                                </a>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                          )}
                        </td>

                        {/* 3. Segmento */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {isVip ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-300/80 dark:border-amber-500/30">
                              <Crown size={11} /> VIP
                            </span>
                          ) : isRecurring ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-blue-500/10 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-blue-500/20">
                              Recurrente
                            </span>
                          ) : isNew ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
                              Nuevo
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400 dark:text-zinc-500 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800">
                              Prospecto
                            </span>
                          )}
                        </td>

                        {/* 4. Órdenes */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="font-mono font-bold text-slate-800 dark:text-zinc-200 bg-slate-100 dark:bg-zinc-800 px-2.5 py-1 rounded-lg">
                            {c.salesCount || 0} {c.salesCount === 1 ? 'venta' : 'ventas'}
                          </span>
                        </td>

                        {/* 5. Inversión Total */}
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-sm text-slate-900 dark:text-white whitespace-nowrap">
                          {fmt(c.totalSpent)}
                        </td>

                        {/* 6. Ticket Promedio */}
                        <td className="py-3.5 px-4 text-right font-mono text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                          {fmt(avgTicket)}
                        </td>

                        {/* 7. Última Compra */}
                        <td className="py-3.5 px-4 text-right text-slate-500 dark:text-zinc-400 font-medium whitespace-nowrap">
                          {dateStr(c.lastPurchase)}
                        </td>

                        {/* 8. Acciones */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelected(c)
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-blue-500/10 transition-colors"
                              title="Ver expediente comercial"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => openEdit(c, e)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-blue-500/10 transition-colors"
                              title="Editar datos"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setConfirmDelete(c)
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                              title="Eliminar cliente"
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
          </div>
        )}

        {/* ─── Pagination Footer ─── */}
        {!loading && filtered.length > 0 && (
          <div className="module-surface p-4 bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
            <div className="flex items-center gap-3">
              <span>
                Mostrando <strong className="text-slate-900 dark:text-white">{Math.min(filtered.length, (currentPage - 1) * pageSize + 1)}</strong> a <strong className="text-slate-900 dark:text-white">{Math.min(filtered.length, currentPage * pageSize)}</strong> de <strong className="text-slate-900 dark:text-white">{filtered.length}</strong> clientes
              </span>

              {/* Page Size Select */}
              <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-zinc-700">
                <span className="text-[11px] text-slate-400">Mostrar:</span>
                <div className="w-[70px]">
                  <CustomSelect
                    compact
                    align="right"
                    searchable={false}
                    value={String(pageSize)}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    options={[
                      { value: '12', label: '12' },
                      { value: '24', label: '24' },
                      { value: '48', label: '48' }
                    ]}
                  />
                </div>
              </div>
            </div>

            {/* Page Buttons */}
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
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
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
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
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
                  title="Página siguiente"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
          </div>
        )}

      </div>

      {/* ═════════════════════════════════════════════════════════
          5. CLIENT COMMERCIAL DOSSIER MODAL (EXPEDIENTE)
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Expediente Comercial — ${selected.name}` : ''}
        width="max-w-2xl"
      >
        {selected && (
          <div className="space-y-4 text-slate-900 dark:text-white">

            {/* Top Summary Banner */}
            <div className="bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/80 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-teal-600 to-teal-700 text-white flex items-center justify-center font-bold text-lg font-display shadow-md">
                  {getInitials(selected.name)}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
                    {selected.name}
                  </h4>
                  {(selected.ruc || selected.document_number) && (
                    <p className="text-xs text-slate-400 dark:text-zinc-400 font-mono">
                      DNI/RUC: {selected.ruc || selected.document_number}
                    </p>
                  )}
                  {selected.phone ? (
                    <div className="flex items-center gap-2 mt-1">
                      <a
                        href={`tel:${selected.phone}`}
                        className="text-xs text-teal-600 dark:text-teal-300 font-mono font-semibold hover:underline flex items-center gap-1"
                      >
                        <Phone size={11} /> {selected.phone}
                      </a>
                      {getWhatsAppUrl(selected.phone, selected.name) && (
                        <a
                          href={getWhatsAppUrl(selected.phone, selected.name)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px] hover:bg-emerald-100 transition-colors"
                        >
                          <MessageCircle size={11} /> WhatsApp
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">Sin teléfono de contacto</p>
                  )}
                </div>
              </div>

              {/* Key Client Metrics */}
              <div className="flex items-center gap-5 text-right">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 font-bold">Órdenes</p>
                  <p className="font-mono font-bold text-slate-900 dark:text-white text-base">{selected.salesCount || 0}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 font-bold">Inversión Total</p>
                  <p className="font-mono font-bold text-teal-600 dark:text-teal-300 text-lg">{fmt(selected.totalSpent)}</p>
                </div>
              </div>
            </div>

            {/* Additional Contact Info if available */}
            {(selected.address || selected.email || selected.notes) && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/40 border border-slate-200/60 dark:border-zinc-800 text-xs space-y-1 text-slate-600 dark:text-zinc-300">
                {selected.email && (
                  <p className="flex items-center gap-2">
                    <Mail size={13} className="text-slate-400" />
                    <span>{selected.email}</span>
                  </p>
                )}
                {selected.address && (
                  <p className="flex items-center gap-2">
                    <MapPin size={13} className="text-slate-400" />
                    <span>{selected.address}</span>
                  </p>
                )}
                {selected.notes && (
                  <p className="flex items-center gap-2 italic text-slate-500 dark:text-zinc-400">
                    <FileText size={13} className="text-slate-400" />
                    <span>{selected.notes}</span>
                  </p>
                )}
              </div>
            )}

            {/* Sales Ledger Breakdown */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Receipt size={14} className="text-teal-600" />
                  <span>Historial de Compras ({selected.sales?.length || 0})</span>
                </h5>
              </div>

              {!selected.sales || selected.sales.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-zinc-800/40 text-center text-xs text-slate-400">
                  Este cliente aún no registra compras liquidadas.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {selected.sales.map((sale) => (
                    <div
                      key={sale.id}
                      className="module-surface p-3 rounded-xl border border-slate-200/70 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {sale.serie || 'B001'}-{String(sale.id).slice(-6).toUpperCase()}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            {sale.status === 'pagado' ? 'Pagado' : 'Pendiente'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(sale.created_at).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                          {fmt(sale.total || sale.amount || 0)}
                        </span>
                        <p className="text-[10px] text-slate-400">
                          {sale.items?.length || 1} {sale.items?.length === 1 ? 'producto' : 'productos'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-secondary text-xs"
              >
                Cerrar Expediente
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ═════════════════════════════════════════════════════════
          6. CONFIRM DELETE CLIENT MODAL
         ═════════════════════════════════════════════════════════ */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar Cliente de la Cartera"
        width="max-w-md"
      >
        {confirmDelete && (
          <div className="space-y-4 text-slate-900 dark:text-white">
            <div className="bg-slate-50 dark:bg-zinc-800/50 rounded-2xl p-4 space-y-2 text-xs border border-slate-200 dark:border-zinc-800">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Cliente:</span>
                <strong className="text-slate-900 dark:text-white font-bold">{confirmDelete.name}</strong>
              </div>
              {confirmDelete.phone && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 dark:text-zinc-400">Teléfono:</span>
                  <span className="font-mono text-slate-700 dark:text-zinc-300">{confirmDelete.phone}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Historial:</span>
                <strong className="font-mono text-slate-900 dark:text-white">
                  {confirmDelete.salesCount || 0} órdenes registradas
                </strong>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2.5">
              <ShieldAlert size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Advertencia:</p>
                <p className="mt-0.5">
                  El cliente será retirado del directorio. Las ventas ya registradas mantendrán su historial contable.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button
                onClick={handleDeleteClient}
                disabled={deleting}
                className="btn-danger cursor-pointer"
              >
                {deleting ? 'Eliminando…' : 'Eliminar Cliente'}
              </button>
            </div>
          </div>
        )}
      </Modal>

    </AppLayout>
  )
}
