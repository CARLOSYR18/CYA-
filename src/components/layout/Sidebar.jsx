import { personalKey } from '../../lib/companyContext'
import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation, matchPath } from 'react-router-dom'
import {
  LayoutDashboard, Boxes, Tags, ArrowLeftRight, ShoppingCart,
  Truck, Users, UserCog, Warehouse, X, Settings2, Sparkles, ShieldAlert,
  ChevronLeft, ChevronRight, ChevronDown, Activity, LogOut, ArrowUpRight,
  Headphones, Bell, FileText
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { companySettingsService } from '../../services/companySettingsService'

const MODULES = [
  {
    to: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    end: true,
  },
  {
    id: 'ventas',
    label: 'VENTAS',
    icon: ShoppingCart,
    items: [
      { to: '/ventas', label: 'Ventas', icon: ShoppingCart },
      { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText },
      { to: '/clientes', label: 'Clientes', icon: Users },
    ],
  },
  {
    id: 'compras',
    label: 'COMPRAS',
    icon: Truck,
    items: [
      { to: '/compras', label: 'Compras', icon: Truck },
      { to: '/proveedores', label: 'Proveedores', icon: Warehouse },
    ],
  },
  {
    id: 'inventario',
    label: 'INVENTARIO',
    icon: Boxes,
    items: [
      { to: '/productos', label: 'Productos', icon: Boxes },
      { to: '/categorias', label: 'Categorías', icon: Tags },
      { to: '/movimientos', label: 'Movimientos', icon: ArrowLeftRight },
    ],
  },
  {
    id: 'administracion',
    label: 'ADMINISTRACIÓN',
    icon: Settings2,
    adminOnly: true,
    items: [
      { to: '/actividad-empleados', label: 'Movimientos Empleados', icon: Activity },
      { to: '/usuarios', label: 'Usuarios y Roles', icon: UserCog },
      { to: '/notificaciones', label: 'Notificaciones', icon: Bell },
      { to: '/planes', label: 'Tu Plan', icon: Sparkles },
      { to: '/configuracion', label: 'Configuración', icon: Settings2 },
    ],
  },
]

const STORAGE_MODULES_KEY = 'cya_sidebar_open_modules'

function getSavedModules() {
  try {
    const raw = localStorage.getItem(personalKey(STORAGE_MODULES_KEY))
    if (raw) return JSON.parse(raw)
  } catch {}
  return null
}

function saveModules(modules) {
  try {
    localStorage.setItem(personalKey(STORAGE_MODULES_KEY), JSON.stringify(modules))
  } catch {}
}

const PLATFORM_LINKS = [
  { to: '/admin-plataforma', label: 'Panel de Plataforma', icon: ShieldAlert },
  { to: '/perfil', label: 'Mi Cuenta Master', icon: UserCog },
]

const navRow = 'group relative flex shrink-0 items-center gap-3 rounded-[10px] transition-colors duration-150'
const activeRow = 'bg-[var(--nav-selected)] text-[color:var(--nav-accent)] before:absolute before:left-0 before:h-5 before:w-[3px] before:rounded-r-full before:bg-[var(--nav-marker)]'
const idleRow = 'text-[color:var(--nav-text)] hover:bg-[var(--nav-hover)] hover:text-[color:var(--nav-ink)]'

function SidebarLink({ item, collapsed, onClick, primary = false }) {
  const { to, end, label, icon: Icon } = item
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      aria-label={label}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        `${navRow} ${collapsed ? 'justify-center' : 'px-3'} ${primary ? 'h-11 text-[14px]' : 'h-11 lg:h-9 text-[13.5px]'} ${isActive ? activeRow + ' font-semibold' : idleRow + ' font-medium'}`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            size={primary ? 19 : 17}
            strokeWidth={isActive ? 2.1 : 1.8}
            className={isActive ? 'shrink-0' : 'shrink-0 text-[color:var(--nav-muted)] group-hover:text-[color:var(--nav-accent)]'}
          />
          {!collapsed && <span className="truncate">{label}</span>}
        </>
      )}
    </NavLink>
  )
}

export default function Sidebar({ isOpen, onClose, isCollapsed = false, onToggleCollapse }) {
  const { user, logout, requestLogout, isAdmin, isPlatformAdmin } = useAuth()
  const [company, setCompany] = useState(() => companySettingsService.getCached(user?.company_id))
  const [companyLoading, setCompanyLoading] = useState(true)
  const [logoError, setLogoError] = useState(false)
  const location = useLocation()
  const [activeFlyout, setActiveFlyout] = useState(null)
  const [openModules, setOpenModules] = useState(() => getSavedModules() || {})
  const activeModule = MODULES.find(mod =>
    mod.items?.some(item => matchPath({ path: item.to, end: false }, location.pathname))
  )
  const effectiveCollapsed = isCollapsed && !isOpen

  useEffect(() => {
    setActiveFlyout(null)
    if (activeModule) {
      setOpenModules(prev => prev[activeModule.id] ? prev : { ...prev, [activeModule.id]: true })
    }
  }, [location.pathname, activeModule])

  useEffect(() => {
    saveModules(openModules)
  }, [openModules])

  useEffect(() => {
    if (!effectiveCollapsed) setActiveFlyout(null)
  }, [effectiveCollapsed])

  useEffect(() => {
    if (!activeFlyout) return
    const handleClickOutside = (e) => {
      if (!e.target.closest('#cya-flyout-container, [data-flyout-trigger]')) {
        setActiveFlyout(null)
      }
    }
    document.addEventListener('pointerdown', handleClickOutside)
    return () => document.removeEventListener('pointerdown', handleClickOutside)
  }, [activeFlyout])

  useEffect(() => {
    setLogoError(false)
  }, [company?.logo_url])

  useEffect(() => {
    let cancelled = false
    const cached = companySettingsService.getCached(user?.company_id)
    setCompany(cached)
    setCompanyLoading(!cached)
    const loadCompany = () => companySettingsService.get().then(c => {
      if (!cancelled && c) setCompany(c)
    }).catch(() => {}).finally(() => {
      if (!cancelled) setCompanyLoading(false)
    })
    loadCompany()
    const handleCompanyChange = (e) => {
      if (e.detail) setCompany(e.detail)
      else if (e.detail === null) setCompany(null)
      else loadCompany()
    }
    window.addEventListener('cya_company_updated', handleCompanyChange)
    return () => {
      cancelled = true
      window.removeEventListener('cya_company_updated', handleCompanyChange)
    }
  }, [user?.company_id])

  const handleLogout = (e) => {
    e?.stopPropagation?.()
    if (onClose) onClose()
    if (requestLogout) requestLogout()
    else if (logout) logout()
  }

  // User display name & role
  const rawName = user?.full_name || ''
  const displayName = rawName && !rawName.includes('@') ? rawName : 'Carlos Yamacacho'

  const userInitials = displayName
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'CD'

  const userRole = (user?.role === 'superadmin' || isPlatformAdmin)
    ? 'Super Admin'
    : (isAdmin ? 'Administrador' : (user?.role === 'vendedor' ? 'Vendedor' : 'Colaborador'))

  const toggleLabel = isCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'
  const modules = isPlatformAdmin ? PLATFORM_LINKS : MODULES.filter(mod => !mod.adminOnly || isAdmin)

  const sidebarNode = (
    <>
      {isOpen && (
        <div
          id="cya-sidebar-backdrop"
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-50 lg:hidden animate-fade-in"
          onClick={onClose}
        />
      )}
      <aside
        id="cya-main-sidebar"
        aria-label="Menú lateral"
        onKeyDown={e => {
          if (e.key !== 'Escape') return
          if (activeFlyout) setActiveFlyout(null)
          else if (isOpen) onClose?.()
        }}
        className={`fixed inset-y-0 left-0 z-50 flex flex-col w-[min(var(--sidebar-width),92vw)] border-r shadow-2xl lg:shadow-none transition-[width,transform,visibility] duration-300 motion-reduce:transition-none ${
          isOpen ? 'translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-[72px]' : 'lg:w-[var(--sidebar-width)]'}`}
      >
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex absolute -right-3.5 top-[18px] z-20 w-7 h-7 rounded-full bg-[var(--nav-bg)] border border-[var(--nav-line)] shadow-sm items-center justify-center text-[color:var(--nav-muted)] hover:text-[color:var(--nav-accent)] hover:bg-[var(--nav-selected)] transition-colors"
            title={toggleLabel}
            aria-label={toggleLabel}
          >
            {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        )}

        <div className={`h-16 flex items-center gap-2 border-b border-[var(--nav-line)] shrink-0 ${effectiveCollapsed ? 'justify-center' : 'justify-between px-4 lg:pr-6'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-10 w-10 rounded-xl overflow-hidden shrink-0 flex items-center justify-center ${
                !isPlatformAdmin && !company && companyLoading ? 'bg-[var(--nav-hover)] animate-pulse' : 'company-logo-badge border border-[var(--nav-line)] p-0.5'
              }`}
              title={isPlatformAdmin ? 'CYA SaaS Platform' : (company?.name || '')}
            >
              {isPlatformAdmin ? (
                <img
                  src="/logo-cya-badge.png"
                  alt="CYA Platform"
                  className="max-h-full max-w-full w-auto h-auto object-contain"
                />
              ) : !company && companyLoading ? (
                <div className="w-5 h-5 rounded-md bg-[var(--nav-line)]" />
              ) : company?.logo_url && !logoError ? (
                <img
                  src={company.logo_url}
                  alt={company.name || 'Logo'}
                  className="max-h-full max-w-full w-auto h-auto object-contain"
                  onError={() => setLogoError(true)}
                />
              ) : (
                <span className="font-display font-extrabold text-sm text-zinc-900 tracking-tight">
                  {(company?.name || 'E').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                </span>
              )}
            </div>
            {!effectiveCollapsed && (
              <div className="min-w-0">
                {!isPlatformAdmin && !company && companyLoading ? (
                  <div className="space-y-1.5 py-0.5">
                    <div className="h-3.5 w-28 rounded bg-[var(--nav-line)] animate-pulse" />
                    <div className="h-2.5 w-20 rounded bg-[var(--nav-hover)] animate-pulse" />
                  </div>
                ) : (
                  <>
                    <p className="font-display font-bold text-[14.5px] leading-tight truncate">
                      {isPlatformAdmin ? 'CYA PLATFORM' : (company?.name || 'Mi Empresa')}
                    </p>
                    <p className="text-[11px] text-[color:var(--nav-muted)] font-medium tracking-wide tabular-nums mt-1 truncate">
                      {isPlatformAdmin ? 'SUPER ADMIN GLOBAL' : !company ? 'Ficha no disponible' : (company.ruc ? `RUC: ${company.ruc}` : 'ERP')}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>

          <button type="button" aria-label="Cerrar menú" onClick={onClose} className="lg:hidden shrink-0 p-2 rounded-lg text-[color:var(--nav-muted)] hover:text-[color:var(--nav-ink)] hover:bg-[var(--nav-hover)] transition-colors">
            <X size={20} />
          </button>
        </div>

        <nav
          aria-label="Navegación principal"
          className={`flex-1 min-h-0 flex flex-col py-3 overscroll-contain ${effectiveCollapsed ? 'overflow-visible gap-2 px-3' : 'overflow-y-auto gap-3 px-4'}`}
        >
          {modules.map(mod => {
            if (!mod.items) {
              return (
                <SidebarLink
                  key={mod.to}
                  item={mod}
                  primary
                  collapsed={effectiveCollapsed}
                  onClick={onClose}
                />
              )
            }

            const Icon = mod.icon
            const isActive = activeModule === mod
            const expanded = effectiveCollapsed ? activeFlyout === mod.id : !!openModules[mod.id]
            const sectionLabel = (
              <span className="text-[10.5px] uppercase tracking-[0.14em] font-bold">
                {mod.label}
              </span>
            )
            const links = mod.items.map(item => (
              <SidebarLink
                key={item.to}
                item={item}
                onClick={() => {
                  setActiveFlyout(null)
                  onClose?.()
                }}
              />
            ))

            if (effectiveCollapsed) {
              return (
                <div
                  key={mod.id}
                  className="relative"
                  onPointerEnter={e => {
                    if (e.pointerType === 'mouse') setActiveFlyout(mod.id)
                  }}
                  onPointerLeave={e => {
                    if (e.pointerType === 'mouse' && !e.currentTarget.matches(':focus-within')) setActiveFlyout(null)
                  }}
                  onBlur={e => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setActiveFlyout(null)
                  }}
                >
                  <button
                    type="button"
                    data-flyout-trigger={mod.id}
                    onClick={() => setActiveFlyout(mod.id)}
                    className={`${navRow} justify-center w-full h-11 ${isActive ? activeRow : expanded ? 'bg-[var(--nav-hover)] text-[color:var(--nav-accent)]' : idleRow}`}
                    aria-label={mod.label}
                    aria-expanded={expanded}
                  >
                    <Icon size={19} />
                  </button>
                  {expanded && (
                    <div
                      id="cya-flyout-container"
                      className={`absolute left-full pl-5 z-20 animate-fade-in ${mod.id === 'administracion' ? 'bottom-0' : 'top-0'}`}
                    >
                      <div className="w-60 p-2 rounded-2xl bg-[var(--nav-bg)] border border-[var(--nav-line)] shadow-xl">
                        <div className="px-3 py-1.5 mb-1 text-[color:var(--nav-muted)]">{sectionLabel}</div>
                        {links}
                      </div>
                    </div>
                  )}
                </div>
              )
            }

            return (
              <div key={mod.id} className="shrink-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenModules(prev => ({ ...prev, [mod.id]: !prev[mod.id] }))}
                  className={`flex items-center gap-3 w-full px-3 h-10 lg:h-8 rounded-lg transition-colors hover:bg-[var(--nav-hover)] hover:text-[color:var(--nav-accent)] ${
                    isActive ? 'text-[color:var(--nav-accent)]' : 'text-[color:var(--nav-muted)]'
                  }`}
                >
                  {sectionLabel}
                  <span className="h-px flex-1 bg-[var(--nav-line)]" />
                  <ChevronDown size={14} className={`transition-transform ${expanded ? '' : '-rotate-90'}`} />
                </button>
                {expanded && <div className="animate-fade-in">{links}</div>}
              </div>
            )
          })}

          <div className="mt-auto pt-2">
            <a
              href="https://wa.me/51940557521?text=Hola,%20necesito%20soporte%20con%20el%20sistema%20ERP"
              target="_blank"
              rel="noreferrer"
              title="Soporte en línea"
              aria-label="Soporte en línea"
              className={`${navRow} ${idleRow} h-11 text-sm font-medium ${effectiveCollapsed ? 'justify-center' : 'px-3'}`}
            >
              <Headphones size={18} className="text-[color:var(--nav-muted)] group-hover:text-[color:var(--nav-accent)]" />
              {!effectiveCollapsed && (
                <>
                  Soporte en línea
                  <ArrowUpRight size={15} className="ml-auto text-[color:var(--nav-muted)]" />
                </>
              )}
            </a>
          </div>
        </nav>

        <div className={`flex shrink-0 items-center gap-2 border-t border-[var(--nav-line)] p-3 ${effectiveCollapsed ? 'flex-col' : ''}`}>
          <NavLink
            to="/perfil"
            onClick={onClose}
            aria-label={`Ver perfil de ${displayName}`}
            title={effectiveCollapsed ? displayName : 'Ver mi perfil'}
            className={`flex items-center gap-3 min-w-0 p-1 rounded-xl hover:bg-[var(--nav-hover)] transition-colors ${effectiveCollapsed ? '' : 'flex-1'}`}
          >
            <span className="relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[var(--nav-selected)] text-[color:var(--nav-accent)] font-bold text-xs">
              {userInitials}
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[color:var(--nav-bg)]" />
            </span>
            {!effectiveCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{displayName}</p>
                <p className="text-xs text-[color:var(--nav-muted)] truncate">{userRole}</p>
              </div>
            )}
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="shrink-0 p-2.5 rounded-lg text-[color:var(--nav-muted)] hover:bg-red-400/10 hover:text-red-700 dark:hover:text-red-300 transition-colors"
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
    </>
  )

  if (typeof document !== 'undefined' && document?.body) {
    return createPortal(sidebarNode, document.body)
  }

  return sidebarNode
}
