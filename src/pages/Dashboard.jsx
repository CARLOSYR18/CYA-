import { personalKey } from '../lib/companyContext'
import { lazy, Suspense, useEffect, useMemo, useState, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Plus, AlertTriangle, RefreshCw, CheckCircle2, Bell, Settings,
  Check, CheckCheck, Sun, Moon, LogOut, Menu, User, Users, Boxes, TrendingUp, Package,
  Wallet, ShoppingBag, CalendarDays, ChevronRight, LayoutDashboard, Receipt,
  FilePlus2, UserPlus, PackagePlus, ArrowLeftRight, Truck
} from 'lucide-react'
import AppLayout, { useLayout } from '../components/layout/AppLayout'
import { Skeleton } from '../components/ui/Skeleton'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { productsService } from '../services/productsService'
import { salesService } from '../services/salesService'
import { categoriesService } from '../services/categoriesService'
import { clientsService } from '../services/clientsService'
import { companySettingsService } from '../services/companySettingsService'
import { inventoryMovementsService } from '../services/inventoryMovementsService'
import { getNotifications, markNotificationAsRead, markAllNotificationsAsRead, unmarkNotificationAsRead } from '../lib/notifications'
import DashboardSales from '../components/DashboardSales'
import Metric from '../components/ui/Metric'
import { QuickActions } from '../components/ui/ModuleInsights'
import { localDay, dateLabel, number, summarizeSales, summarizeStock, rankings } from '../utils/dashboard'
import './Dashboard.css'

const DashboardAnalytics = lazy(() => import('../components/DashboardAnalytics'))

export default function Dashboard() {
  return (
    <AppLayout title="Resumen general" noTopbar noPadding>
      <DashboardContent />
    </AppLayout>
  )
}

function Ranking({ title, to, icon: Icon, children }) {
  return (
    <section className="db-card db-ranking">
      <Link to={to} className="db-flex">
        <Icon size={17} /><h2>{title}</h2><ArrowUpRight size={16} className="ml-auto" />
      </Link>
      {children}
    </section>
  )
}

function DashboardContent() {
  const navigate = useNavigate()
  const { user, logout, requestLogout, isPlatformAdmin } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const { openSidebar } = useLayout()

  // ERP Backend States
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [sales, setSales] = useState(() => salesService.getCached?.() || [])
  const [categories, setCategories] = useState(() => categoriesService.getCached?.() || [])
  const [clients, setClients] = useState(() => clientsService.getCached?.() || [])
  const [movements, setMovements] = useState(() => inventoryMovementsService.getCached?.() || [])
  const [company, setCompany] = useState(() => companySettingsService.getCached?.(user?.company_id))
  const [loading, setLoading] = useState(() => !salesService.hasCache?.() || !productsService.hasCache?.())
  const [unavailable, setUnavailable] = useState([])
  const salesReady = !unavailable.includes('ventas')
  const stockReady = !unavailable.includes('productos')
  const categoriesReady = !unavailable.includes('categorías')
  const chartsReady = salesReady && stockReady && categoriesReady && !unavailable.includes('movimientos')
  const loadVersion = useRef(0)
  const salesRef = useRef(null)

  useEffect(() => {
    const cached = companySettingsService.getCached?.(user?.company_id)
    if (cached) setCompany(cached)
    else if (!user?.company_id) setCompany(null)
    const handleCompanyUpdate = (e) => {
      if (e.detail) setCompany(e.detail)
      else if (e.detail === null) setCompany(null)
    }
    window.addEventListener('cya_company_updated', handleCompanyUpdate)
    return () => window.removeEventListener('cya_company_updated', handleCompanyUpdate)
  }, [user?.company_id])

  // Interactive UI States (Default: Sol Peruano 'S/')
  const [currency, setCurrency] = useState(() => {
    try {
      return localStorage.getItem(personalKey('dashboard_currency')) || 'S/'
    } catch {
      return 'S/'
    }
  })

  const toggleCurrency = () => {
    setCurrency(prev => {
      const next = prev === 'S/' ? '$' : 'S/'
      try {
        localStorage.setItem(personalKey('dashboard_currency'), next)
      } catch {}
      return next
    })
  }
  // Topbar Dropdowns
  const [userDropdownOpen, setUserDropdownOpen] = useState(false)
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const userMenuRef = useRef(null)
  const notifMenuRef = useRef(null)

  const companyId = user?.company_id || 'default'

  // Fetch notifications with real-time sync across components
  const refreshNotifs = () => {
    getNotifications(companyId).then(list => setNotifications(list || [])).catch(() => {})
  }

  useEffect(() => {
    refreshNotifs()
    const handleUpdate = () => refreshNotifs()
    window.addEventListener('cya_notifications_updated', handleUpdate)
    return () => window.removeEventListener('cya_notifications_updated', handleUpdate)
  }, [companyId])

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length
  }, [notifications])

  const handleMarkAllRead = (e) => {
    e?.stopPropagation()
    const allIds = notifications.map(n => n.id)
    markAllNotificationsAsRead(allIds, companyId)
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
  }

  const handleToggleRead = (id, currentIsRead) => {
    if (currentIsRead) {
      unmarkNotificationAsRead(id, companyId)
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: false } : n))
    } else {
      markNotificationAsRead(id, companyId)
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n))
    }
  }

  const handleItemClick = (n) => {
    markNotificationAsRead(n.id, companyId)
    setNotifications(prev => prev.map(item => item.id === n.id ? { ...item, isRead: true } : item))
    setNotifDropdownOpen(false)
    if (n.link) navigate(n.link)
  }


  useEffect(() => {
    const outside = event => {
      if (!userMenuRef.current?.contains(event.target)) setUserDropdownOpen(false)
      if (!notifMenuRef.current?.contains(event.target)) setNotifDropdownOpen(false)
    }
    const close = event => {
      if (event.key === 'Escape') {
        setUserDropdownOpen(false)
        setNotifDropdownOpen(false)
      }
    }
    document.addEventListener('click', outside)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('click', outside)
      document.removeEventListener('keydown', close)
    }
  }, [])

  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await loadData(true)
      const notifs = await getNotifications(companyId).catch(() => [])
      setNotifications(notifs || [])
    } finally {
      setTimeout(() => setRefreshing(false), 550)
    }
  }

  const loadData = async (force = false) => {
    const version = ++loadVersion.current
    const opts = force ? { forceRefresh: true } : {}
    const requests = [
      [productsService.list(opts), setProducts, 'productos'],
      [salesService.list(opts), setSales, 'ventas'],
      [categoriesService.list(opts), setCategories, 'categorías'],
      [clientsService.list(opts), setClients, 'clientes'],
      [companySettingsService.get(opts), setCompany, 'empresa'],
      [inventoryMovementsService.list(opts), setMovements, 'movimientos']
    ]
    const results = await Promise.allSettled(requests.map(([promise]) => promise))
    if (version !== loadVersion.current) return
    const failed = []
    results.forEach((result, index) => {
      const [, apply, label] = requests[index]
      if (result.status === 'fulfilled' && result.value != null) apply(result.value)
      else failed.push(label)
    })
    setUnavailable(failed)
    setLoading(false)
  }

  useEffect(() => {
    loadData()
    const reload = () => loadData()
    window.addEventListener('cya_cache_invalidated', reload)
    return () => {
      loadVersion.current++
      window.removeEventListener('cya_cache_invalidated', reload)
    }
  }, [user?.id, user?.company_id])

  // Currency Formatter
  const formatMoney = (val) => {
    const num = Number(val) || 0
    const str = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return `${currency} ${str}`
  }

  const invoices = useMemo(() => {
    const customers = new Map(clients.map(c => [c.id, c]))
    const catalog = new Map(products.map(p => [p.id, p.name]))
    return sales.map(sale => {
      const client = customers.get(sale.client_id)
      return {
        ...sale,
        client,
        raw: sale,
        customer: client?.name || sale.client_name || sale.client?.name || 'Venta directa',
        code: sale.series && sale.correlative ? `${sale.series}-${sale.correlative}` : `VTA-${String(sale.id).slice(-4).toUpperCase()}`,
        day: localDay(sale.created_at),
        total: salesService.saleTotal(sale),
        items: (sale.items || []).map(item => ({
          product_id: item.product_id,
          name: catalog.get(item.product_id) || item.name || item.product_name || 'Producto sin nombre',
          price: Number(item.unit_price ?? item.price) || 0,
          qty: Number(item.quantity) || 1
        }))
      }
    }).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
  }, [clients, products, sales])

  const today = localDay(new Date())
  const month = today.slice(0, 7)
  const totals = useMemo(() => summarizeSales(invoices, month), [invoices, month])
  const stock = useMemo(() => summarizeStock(products, categories), [products, categories])
  const top = useMemo(() => rankings(invoices), [invoices])

  const renderNotifMenu = () => (
    <div className="relative" ref={notifMenuRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setUserDropdownOpen(false)
          setNotifDropdownOpen(o => !o)
        }}
        className="db-icon relative"
        title="Notificaciones y alertas"
        aria-label="Notificaciones"
      >
        <Bell size={17} className="shrink-0 pointer-events-none" />
        {unreadCount > 0 && (
          <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center absolute -top-1 -right-1 ring-2 ring-white dark:ring-[#121420] pointer-events-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {notifDropdownOpen && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/30 dark:bg-black/50 backdrop-blur-[2px] z-40 sm:hidden"
            onClick={(e) => {
              e.stopPropagation()
              setNotifDropdownOpen(false)
            }}
          />

          <div
            className="fixed inset-x-3 top-[68px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-[350px] max-w-sm mx-auto sm:mx-0 bg-white dark:bg-[#1E2038] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 p-3 z-50 animate-scale-in"
            style={{ boxShadow: '0 10px 30px rgba(0,0,0,0.12)' }}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white">Notificaciones</p>
                {unreadCount > 0 ? (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.2 bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300 rounded-full font-mono">
                    {unreadCount}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-1.5 py-0.2 bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300 rounded-full font-mono">
                    0
                  </span>
                )}
              </div>
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[10.5px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline flex items-center gap-1 cursor-pointer transition-colors"
                  title="Marcar todas como leídas"
                >
                  <CheckCheck size={13} />
                  <span>Marcar todas leídas</span>
                </button>
              ) : (
                <span className="text-[10px] text-emerald-500 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <Check size={11} strokeWidth={2.5} />
                  <span>Todas leídas</span>
                </span>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="p-4 text-center">
                <CheckCircle2 size={24} className="text-emerald-500 mx-auto mb-1.5 opacity-80" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">No hay alertas pendientes</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Inventario y cobros al día</p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {notifications.slice(0, 8).map((n, i) => {
                  const isDanger = n.type === 'danger'
                  const isRead = !!n.isRead
                  return (
                    <div
                      key={n.id || i}
                      onClick={() => handleItemClick(n)}
                      className={`w-full text-left p-2.5 rounded-xl transition-all cursor-pointer group flex items-start gap-2.5 border ${
                        isRead
                          ? 'bg-slate-50/60 dark:bg-white/[0.02] border-slate-100 dark:border-white/5 opacity-70 hover:opacity-100'
                          : 'bg-slate-50 dark:bg-white/5 border-transparent hover:border-blue-200 dark:hover:border-blue-500/30 hover:bg-blue-50/50 dark:hover:bg-blue-900/20'
                      }`}
                    >
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                          isRead
                            ? 'bg-slate-300 dark:bg-zinc-600'
                            : isDanger
                            ? 'bg-rose-500 animate-pulse'
                            : 'bg-amber-500'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-xs font-bold truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${
                            isRead
                              ? 'text-slate-500 dark:text-slate-400 font-medium'
                              : isDanger
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}>
                            {n.title}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                              isRead
                                ? 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                                : isDanger
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                            }`}>
                              {isRead ? 'Leída' : isDanger ? 'Crítico' : 'Atención'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleToggleRead(n.id, isRead)
                              }}
                              title={isRead ? 'Marcar como no leída' : 'Marcar como leída'}
                              className={`p-1 rounded-md transition-colors cursor-pointer ${
                                isRead
                                  ? 'text-slate-400 hover:text-blue-600 hover:bg-slate-200 dark:hover:bg-zinc-700'
                                  : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              }`}
                            >
                              <Check size={13} strokeWidth={isRead ? 2.5 : 2} className={isRead ? 'text-emerald-500' : 'text-slate-400'} />
                            </button>
                          </div>
                        </div>
                        <p className={`text-[11px] mt-0.5 line-clamp-2 leading-tight ${isRead ? 'text-slate-400 dark:text-zinc-500' : 'text-slate-600 dark:text-slate-300'}`}>
                          {n.message}
                        </p>
                        <span className={`text-[10px] font-medium inline-flex items-center gap-0.5 mt-1 group-hover:underline ${isRead ? 'text-slate-400 dark:text-zinc-500' : 'text-blue-500'}`}>
                          Ir al producto / detalle →
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setNotifDropdownOpen(false)
                  navigate('/notificaciones')
                }}
                className="w-full text-center py-2 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Ver todas las notificaciones y registro</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )

  // Helper renderer for User Profile Dropdown
  const renderUserMenu = () => (
    <div className="relative" ref={userMenuRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setNotifDropdownOpen(false)
          setUserDropdownOpen(o => !o)
        }}
        className="flex items-center cursor-pointer focus:outline-none"
        title="Perfil de usuario"
      >
        <div
          className={`h-8 w-8 sm:h-9 sm:w-9 rounded-full overflow-hidden ring-2 ring-transparent hover:ring-teal-400 transition-all shadow-2xs border border-slate-200/80 dark:border-white/10 flex items-center justify-center ${
            user?.avatar_url ? 'bg-white' : 'bg-teal-800'
          }`}
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user?.full_name || 'Usuario'}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
            />
          ) : (
            <span className="text-[11px] font-extrabold text-white uppercase font-display tracking-tight">
              {(user?.full_name || user?.email || 'U')
                .trim()
                .split(/\s+/)
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
          )}
        </div>
      </button>
      {userDropdownOpen && (
        <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#1E2038] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 p-2 z-40">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-white/10 flex items-center gap-2.5">
            {(company?.logo_url || user?.avatar_url) && (
              <div
                className="company-logo-badge h-8 w-8 rounded-xl overflow-hidden ring-1 ring-indigo-500/20 border border-slate-200/80 dark:border-white/10 shrink-0 flex items-center justify-center p-0.5"
                style={{ backgroundColor: '#ffffff' }}
              >
                <img src={company?.logo_url || user?.avatar_url} alt="Logo" className="max-h-full max-w-full w-auto h-auto object-contain" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {user?.full_name || company?.name || 'Administrador'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{user?.email || ''}</p>
            </div>
          </div>
          <div className="pt-1 space-y-0.5">
            <button
              onClick={() => {
                setUserDropdownOpen(false)
                navigate('/perfil')
              }}
              className="w-full text-left px-3 py-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded-lg flex items-center gap-2 font-medium cursor-pointer"
            >
              <User size={13} /> Mi Perfil y Cuenta
            </button>
            {(user?.role === 'admin' || user?.role === 'superadmin' || isPlatformAdmin) && (
              <button
                onClick={() => {
                  setUserDropdownOpen(false)
                  navigate('/configuracion')
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg flex items-center gap-2 cursor-pointer"
              >
                <Settings size={13} /> Configuración de Empresa
              </button>
            )}
            <button
              onClick={() => {
                setUserDropdownOpen(false)
                if (requestLogout) requestLogout()
                else logout()
              }}
              className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg flex items-center gap-2 font-semibold cursor-pointer"
            >
              <LogOut size={13} /> Cerrar Sesión
            </button>
          </div>
        </div>
      )}
    </div>
  )

  const [filters, setFilters] = useState({})
  const showSales = selection => {
    setFilters(selection)
    salesRef.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="db">
      <div className="db-toolbar">
        <div className="db-flex min-w-0">
          <button className="lg:hidden" onClick={openSidebar} aria-label="Abrir menú"><Menu size={21} /></button>
          <LayoutDashboard className="hidden lg:block shrink-0" size={17} />
          <span className="hidden sm:block truncate">{company?.name || 'Mi empresa'}</span>
          <ChevronRight size={14} className="hidden sm:block shrink-0" />
          <b>Dashboard</b>
        </div>
        <div className="db-tools">
          <button className="db-icon" onClick={toggleCurrency} title="Cambiar símbolo de moneda, sin conversión de importes">{currency === 'S/' ? 'PEN' : 'USD*'}</button>
          <button className="db-icon" onClick={toggleTheme} aria-label="Cambiar tema">{isDark ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button className="db-icon" onClick={handleRefresh} disabled={refreshing} aria-label="Actualizar datos">
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
          {renderNotifMenu()}
          {renderUserMenu()}
        </div>
      </div>

      <div className="db-body">
        <div className="db-title db-between">
          <div>
            <span className="sm:hidden db-company">{company?.name || 'Mi empresa'}</span>
            <h1>Resumen general</h1>
            <p className="db-flex"><CalendarDays size={14} />{dateLabel(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            {currency === '$' && <p>* Solo cambia el símbolo. Los importes conservan su valor original.</p>}
          </div>
          <div className="db-flex">
            <Link to="/compras/nueva" className="db-btn"><ShoppingBag size={16} />Nueva compra</Link>
            <Link to="/ventas/nueva" title="Punto de venta" className="db-btn db-primary"><Plus size={17} />Nueva venta</Link>
          </div>
        </div>
        {unavailable.length > 0 && (
          <div role="alert" className="db-card db-between p-3">
            <span>No se pudo cargar la información de {new Intl.ListFormat('es').format(unavailable)}.</span>
            <button className="db-link" disabled={refreshing} onClick={handleRefresh}>
              {refreshing ? 'Actualizando…' : 'Reintentar'}
            </button>
          </div>
        )}
        {loading ? (
          <div role="status" aria-label="Cargando resumen">
            <div className="db-metrics">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-36" />)}</div>
            <Skeleton className="h-96 mt-4" />
          </div>
        ) : (
          <>
            <div className="db-metrics">
              <Metric icon={TrendingUp} title="Ventas del mes" tone="teal" unavailable={!salesReady}
                value={formatMoney(totals.billed)}
                caption={`${number(totals.count)} ${totals.count === 1 ? 'venta' : 'ventas'} · Prom. ${formatMoney(totals.average)}`}
                onClick={() => showSales({ month, status: 'activas' })} />
              <Metric icon={Wallet} title="Por cobrar" tone="amber" unavailable={!salesReady}
                value={formatMoney(totals.pending)}
                caption={totals.unpaid === 1 ? '1 venta pendiente' : `${number(totals.unpaid)} ventas pendientes`}
                onClick={() => showSales({ status: 'pendiente' })} />
              <Metric icon={Boxes} title="Valor del inventario" tone="blue" to="/movimientos" unavailable={!stockReady}
                value={formatMoney(stock.value)} caption={`${number(stock.units)} unidades físicas`} />
              <Metric icon={Package} title="Productos" tone="violet" to="/productos" unavailable={!stockReady}
                value={number(products.length)}
                caption={categoriesReady ? `${number(categories.length)} ${categories.length === 1 ? 'categoría' : 'categorías'} · ${stock.alerts.length} con stock bajo` : 'Categorías no disponibles'} />
            </div>

            <div className={chartsReady ? 'db-analytics' : undefined}>
              {chartsReady && <Suspense fallback={<><Skeleton className="h-96" /><Skeleton className="h-96" /></>}>
                <DashboardAnalytics {...{ stock, invoices, movements, today, formatMoney, currency }} />
              </Suspense>}
              <QuickActions actions={[
                { icon: FilePlus2, label: 'Nueva cotización', onClick: () => navigate('/cotizaciones/nueva') },
                { icon: UserPlus, label: 'Nuevo cliente', onClick: () => navigate('/clientes/nuevo') },
                { icon: PackagePlus, label: 'Nuevo producto', onClick: () => navigate('/productos/nuevo') },
                { icon: ArrowLeftRight, label: 'Nuevo movimiento', onClick: () => navigate('/movimientos/nuevo') },
                { icon: Truck, label: 'Nuevo proveedor', onClick: () => navigate('/proveedores/nuevo') },
                { icon: Wallet, label: 'Por cobrar', count: salesReady ? number(totals.unpaid) : null, onClick: () => salesReady ? showSales({ status: 'pendiente' }) : navigate('/ventas') },
              ]} />
            </div>

            {salesReady && <div ref={salesRef} className="scroll-mt-4">
              <DashboardSales {...{ invoices, products, company, formatMoney, currency, filters, setFilters }}
                onPaid={id => setSales(prev => prev.map(s => s.id === id ? { ...s, status: 'pagado' } : s))} />
            </div>}

            {stockReady && salesReady && !unavailable.includes('clientes') && <div className="db-rankings">
              <Ranking title="Reposición de stock" icon={AlertTriangle} to="/compras">
                <p className="db-caption">{stock.available} de {stock.physical} productos físicos disponibles</p>
                {stock.alerts.slice(0, 5).map(p => (
                  <div className="db-between db-entry" key={p.id}>
                    <div>{p.name}<small>Mínimo {number(p.minimum)}</small></div>
                    <b className="db-warning">{p.stock <= 0 ? 'Agotado' : `${number(p.stock)} uds.`}</b>
                  </div>
                ))}
                {!stock.alerts.length && (
                  <p className="db-empty"><CheckCircle2 size={20} />{stock.physical ? 'Sin alertas de stock' : 'Sin productos físicos'}</p>
                )}
              </Ranking>
              {['products', 'clients'].map(key => {
                const isProduct = key === 'products'
                return (
                  <Ranking key={key} title={isProduct ? 'Productos más vendidos' : 'Principales clientes'}
                    to={isProduct ? '/productos' : '/clientes'} icon={isProduct ? Receipt : Users}>
                    <p className="db-caption">{isProduct ? 'Unidades vendidas' : number(clients.length) + ' clientes registrados'} · Histórico</p>
                    {top[key].map((row, index) => (
                      <div className="db-flex db-entry" key={row.key}>
                        <span>{index + 1}</span>
                        <div>{row.name}<small>{number(row.qty)} {isProduct ? 'uds.' : 'ventas'}</small></div>
                        <b>{formatMoney(row.amount)}</b>
                      </div>
                    ))}
                    {!top[key].length && <p className="db-empty">Sin ventas registradas</p>}
                  </Ranking>
                )
              })}
            </div>}
          </>
        )}
      </div>
    </div>
  )
}
