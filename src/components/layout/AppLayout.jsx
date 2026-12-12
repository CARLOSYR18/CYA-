import { personalKey } from '../../lib/companyContext'
import { useState, createContext, useContext } from 'react'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

export const LayoutContext = createContext({
  openSidebar: () => {},
  closeSidebar: () => {},
  sidebarOpen: false,
  isCollapsed: false,
  toggleCollapse: () => {}
})

export const useLayout = () => useContext(LayoutContext)

export default function AppLayout({ title, children, noTopbar = false, noPadding = false }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem(personalKey('cya_sidebar_collapsed')) === 'true'
    } catch {
      return false
    }
  })

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(personalKey('cya_sidebar_collapsed'), String(next))
      } catch {}
      return next
    })
  }

  const layoutValue = {
    openSidebar: () => setSidebarOpen(true),
    closeSidebar: () => setSidebarOpen(false),
    sidebarOpen,
    isCollapsed,
    toggleCollapse
  }

  return (
    <LayoutContext.Provider value={layoutValue}>
      {/* Sidebar fijo e independiente de cualquier contenedor de contenido */}
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        isCollapsed={isCollapsed}
        onToggleCollapse={toggleCollapse}
      />
      <div className="erp-shell min-h-screen antialiased transition-colors duration-200">
        <div
          className={`${
            isCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[var(--sidebar-width)]'
          } flex flex-col min-h-screen w-full min-w-0 max-w-full overflow-x-hidden transition-[padding] duration-300 ease-in-out`}
        >
          {!noTopbar && (
            <Topbar
              title={title}
              onOpenSidebar={() => setSidebarOpen(true)}
              isCollapsed={isCollapsed}
              onToggleCollapse={toggleCollapse}
            />
          )}
          <main className={`flex-1 w-full min-w-0 ${noPadding ? '' : 'erp-main'}`}>
            {children}
          </main>
        </div>
      </div>
    </LayoutContext.Provider>
  )
}
