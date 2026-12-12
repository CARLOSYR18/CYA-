import {
  Wallet, Plus, Pencil, Trash2, Search, Boxes, ImageOff, X, Filter, LayoutGrid, List,
  AlertTriangle, CheckCircle2, Package, Layers, ZoomIn, ZoomOut, FileSpreadsheet, ChevronRight,
  ChevronLeft, TrendingUp, Eye, ScanBarcode
} from 'lucide-react'
import { summarizeStock } from '../utils/dashboard'
import ModuleHeader from '../components/ui/ModuleHeader'
import Metric from '../components/ui/Metric'
import { Breakdown, InventoryBreakdown, QuickActions } from '../components/ui/ModuleInsights'
import { useEffect, useMemo, useState, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import BarcodeScannerModal from '../components/ui/BarcodeScannerModal'
import CustomSelect from '../components/ui/CustomSelect'
import { useBarcodeGun } from '../hooks/useBarcodeGun'
import { playScanSuccess, playScanError } from '../utils/audioFeedback'
import { productsService } from '../services/productsService'
import { categoriesService } from '../services/categoriesService'
import { suppliersService } from '../services/suppliersService'

const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtN = (n) => (Number(n) || 0).toLocaleString('es-PE')

export default function Products() {
  const navigate = useNavigate()
  const location = useLocation()

  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [categories, setCategories] = useState(() => categoriesService.getCached?.() || [])
  const [suppliers, setSuppliers] = useState(() => suppliersService.getCached?.() || [])
  const [loading, setLoading] = useState(() => !productsService.hasCache?.())

  // Filters & Views — DEFAULT TO 'grid' AS REQUESTED BY USER
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [stockFilter, setStockFilter] = useState('ALL') // 'ALL' | 'AVAILABLE' | 'LOW' | 'OUT' | 'KITS'
  const [viewMode, setViewMode] = useState('grid') // 'grid' (DEFAULT) | 'table'
  const [showMetrics, setShowMetrics] = useState(true)

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(12)

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Toast / notification after returning from /productos/nuevo or /productos/editar/:id
  const [successToast, setSuccessToast] = useState(
    location.state?.created
      ? `¡Producto "${location.state?.productName || ''}" registrado exitosamente!`
      : location.state?.updated
      ? `¡Producto "${location.state?.productName || ''}" actualizado correctamente!`
      : ''
  )

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [successToast])

  // ─── Lightbox / Image Preview with Seamless Zoom ───
  const [lightboxProduct, setLightboxProduct] = useState(null)
  const [zoomScale, setZoomScale] = useState(1)

  // ─── Barcode Scanner States ───
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scanToast, setScanToast] = useState('')

  const handleBarcodeScanned = useCallback((scannedCode) => {
    const code = (scannedCode || '').trim()
    if (!code) return

    setSearch(code)
    setCurrentPage(1)

    const matches = products.filter((p) => {
      const q = code.toLowerCase()
      return (p.sku && p.sku.toLowerCase().includes(q)) || (p.name && p.name.toLowerCase().includes(q))
    })

    if (matches.length > 0) {
      playScanSuccess()
      setScanToast(`✓ Código escaneado: "${code}" (${matches.length} ${matches.length === 1 ? 'producto encontrado' : 'productos encontrados'})`)
    } else {
      playScanError()
      setScanToast(`⚠️ Código "${code}" no coincide con ningún producto del catálogo`)
    }
    setTimeout(() => setScanToast(''), 4500)
  }, [products])

  // Soporte directo para pistolas lectoras de código de barras USB / Bluetooth
  useBarcodeGun(handleBarcodeScanned)

  async function loadAll(options = {}) {
    if (!productsService.hasCache?.() && !options?.silent) setLoading(true)
    const safetyTimer = setTimeout(() => {
      setLoading(false)
    }, 4000)

    try {
      const [p, c, s] = await Promise.all([
        productsService.list(options).catch(() => []),
        categoriesService.list(options).catch(() => []),
        suppliersService.list(options).catch(() => [])
      ])
      setProducts(p || [])
      setCategories(c || [])
      setSuppliers(s || [])
    } catch (e) {
      console.error(e)
    } finally {
      clearTimeout(safetyTimer)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()

    const handleCacheInvalidated = (e) => {
      const tbl = e?.detail?.table
      if (!tbl || tbl === 'products' || tbl === 'categories' || tbl === 'suppliers' || tbl === 'inventory_movements') {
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

  /* ─── Computed Statistics ─── */
  const stats = useMemo(() => {
    const totalSkus = products.length
    const stock = summarizeStock(products, [])
    const totalUnits = stock.units
    const inventoryValuation = stock.value
    const outOfStockCount = stock.physical - stock.available
    const lowStockCount = stock.alerts.length - outOfStockCount
    const kitsCount = totalSkus - stock.physical

    return {
      totalSkus,
      totalUnits,
      inventoryValuation,
      lowStockCount,
      outOfStockCount,
      kitsCount,
      alertsCount: lowStockCount + outOfStockCount
    }
  }, [products])

  /* ─── Filtered Products ─── */
  const filtered = useMemo(() => {
    let result = products

    // Text search
    const q = search.trim().toLowerCase()
    if (q) {
      result = result.filter(
        (p) => p.name.toLowerCase().includes(q) || (p.sku && p.sku.toLowerCase().includes(q))
      )
    }

    // Category filter
    if (selectedCategory !== 'ALL') {
      result = result.filter((p) => p.category_id === selectedCategory)
    }

    // Stock condition filter
    if (stockFilter === 'AVAILABLE') {
      result = result.filter((p) => (Number(p.stock) || 0) > (Number(p.min_stock ?? 5) || 0))
    } else if (stockFilter === 'LOW') {
      result = result.filter(
        (p) => (Number(p.stock) || 0) <= (Number(p.min_stock ?? 5) || 0) && (Number(p.stock) || 0) > 0
      )
    } else if (stockFilter === 'OUT') {
      result = result.filter((p) => (Number(p.stock) || 0) <= 0)
    } else if (stockFilter === 'KITS') {
      result = result.filter((p) => p.is_kit)
    }

    return result
  }, [products, search, selectedCategory, stockFilter])

  // Reset pagination on filter change
  useEffect(() => {
    setCurrentPage(1)
  }, [search, selectedCategory, stockFilter])

  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, currentPage, pageSize])

  const totalPages = Math.ceil(filtered.length / pageSize) || 1

  const catName = useCallback(
    (id) => categories.find((c) => c.id === id)?.name || 'Sin categoría',
    [categories]
  )

  const supName = useCallback(
    (id) => suppliers.find((s) => s.id === id)?.name || 'Sin proveedor',
    [suppliers]
  )

  /* ─── Delete Product ─── */
  async function handleDelete() {
    if (!confirmDelete) return
    setDeleting(true)
    try {
      await productsService.remove(confirmDelete.id)
      setConfirmDelete(null)
      loadAll()
    } catch (e) {
      console.error(e)
    } finally {
      setDeleting(false)
    }
  }

  /* ─── Export to Excel / CSV ─── */
  const handleExportExcel = () => {
    const headers = [
      'SKU / Código',
      'Nombre del Producto',
      'Categoría',
      'Proveedor',
      'Stock Actual',
      'Unidad de Medida',
      'Precio de Costo (S/)',
      'Precio de Venta (S/)',
      'Margen Comercial (%)',
      'Es Combo / Kit'
    ]

    const rows = filtered.map((p) => {
      const margin =
        p.cost_price > 0 && p.sale_price > p.cost_price
          ? Math.round(((p.sale_price - p.cost_price) / p.cost_price) * 100)
          : 0
      return [
        `"${(p.sku || '').replace(/"/g, '""')}"`,
        `"${(p.name || '').replace(/"/g, '""')}"`,
        `"${catName(p.category_id).replace(/"/g, '""')}"`,
        `"${supName(p.supplier_id).replace(/"/g, '""')}"`,
        Number(p.stock) || 0,
        `"${p.unit || 'uds.'}"`,
        Number(p.cost_price || 0).toFixed(2),
        Number(p.sale_price || 0).toFixed(2),
        `${margin}%`,
        p.is_kit ? 'SÍ' : 'NO'
      ]
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `catalogo-productos-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const openLightbox = (product) => {
    if (!product?.image_url) return
    setLightboxProduct(product)
    setZoomScale(1)
  }

  const closeLightbox = () => {
    setLightboxProduct(null)
    setZoomScale(1)
  }

  return (
    <AppLayout title="Productos">
      <div className="module-page mx-auto pb-32 sm:pb-40">

        {/* ═════════════════════════════════════════════════════════
            SUCCESS TOAST NOTIFICATION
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

        <ModuleHeader title="Productos" description="Administra precios, existencias y reposición.">
          <div className="module-actions flex">
            {/* Toggle Metrics */}
            <button
              type="button"
              onClick={() => setShowMetrics((prev) => !prev)}
              className="module-button inline-flex"
              title="Mostrar u ocultar métricas y gráficas"
            >
              <TrendingUp size={14} className="text-slate-400 dark:text-zinc-400" />
              <span className="hidden sm:inline">{showMetrics ? 'Ocultar resumen' : 'Ver resumen'}</span>
            </button>

            {/* Export Excel */}
            <button
              type="button"
              onClick={handleExportExcel}
              className="module-button hidden sm:inline-flex"
              title="Descargar catálogo en Excel / CSV"
            >
              <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span>Exportar</span>
            </button>

            {/* + Registrar Producto Primary Button */}
            <button
              type="button"
              onClick={() => navigate('/productos/nuevo')}
              className="module-button inline-flex module-primary"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>Registrar Producto</span>
            </button>
          </div>
        </ModuleHeader>

        {showMetrics && (
          <div className="db-metrics">
            <Metric loading={loading} icon={Package} tone="teal" title="Productos"
              value={stats.totalSkus} caption={`${stats.kitsCount} combos · ${stats.totalSkus - stats.kitsCount} simples`} />
            <Metric loading={loading} icon={Wallet} tone="blue" title="Valor del inventario"
              value={fmt(stats.inventoryValuation)} caption="Productos físicos" />
            <Metric loading={loading} icon={Boxes} tone="violet" title="Unidades"
              value={fmtN(stats.totalUnits)} caption="Existencias sin combos" />
            <Metric loading={loading} icon={AlertTriangle} tone="amber" title="Alertas de stock"
              value={stats.alertsCount} caption={`${stats.outOfStockCount} agotados · ${stats.lowStockCount} con stock bajo`} />
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. MIDDLE SECTION: 3 CARDS (CHART, DONUT, ACCIONES)
           ═════════════════════════════════════════════════════════ */}
        {showMetrics && (
          <div className="module-insights">
            <InventoryBreakdown products={products} categories={categories} format={fmt} />
            <Breakdown title="Stock físico" rows={[
              ['Sobre el mínimo', stats.totalSkus - stats.kitsCount - stats.alertsCount],
              ['Stock bajo', stats.lowStockCount], ['Agotados', stats.outOfStockCount]
            ]} />
            <QuickActions actions={[
              { icon: Plus, label: "Nuevo producto", onClick: () => navigate('/productos/nuevo') },
              { icon: Layers, label: "Nueva categoría", onClick: () => navigate('/categorias/nueva') },
              { icon: FileSpreadsheet, label: "Exportar catálogo", onClick: handleExportExcel },
              { icon: TrendingUp, label: "Movimientos", onClick: () => navigate('/movimientos') },
            ]} />
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            3. CONTROL BAR (SEARCH, CATEGORY, PILLS, VIEW SWITCH)
           ═════════════════════════════════════════════════════════ */}
        <div className="module-surface bg-white dark:bg-[#141417] rounded-xl border border-slate-200/90 dark:border-zinc-800/90 p-3 sm:p-3.5 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">

            {/* Search Input con botón de escáner integrado */}
            <div className="relative flex-1 w-full lg:max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
              <input
                className="w-full bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl pl-9 pr-24 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-900 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/10 transition-all outline-none font-medium"
                placeholder="Buscar por nombre de producto o SKU…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                    title="Limpiar búsqueda"
                  >
                    <X size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer border border-indigo-200/50 dark:border-indigo-800/50 active:scale-95"
                  title="Escanear código de barras con la cámara"
                >
                  <ScanBarcode size={13} />
                  <span className="hidden sm:inline">Escanear</span>
                </button>
              </div>
            </div>

            {/* Category Dropdown & View Mode Switch */}
            <div className="flex items-center gap-2 w-full lg:w-auto justify-between lg:justify-end">
              <div className="flex-1 lg:flex-none lg:w-[210px] min-w-0">
                <CustomSelect
                  compact
                  icon={Filter}
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  options={[
                    { value: 'ALL', label: 'Todas las categorías' },
                    ...categories.map((c) => ({ value: c.id, label: c.name }))
                  ]}
                />
              </div>

              {/* View Switch: Grid (DEFAULT) vs Table */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-zinc-800 rounded-xl border border-slate-200/80 dark:border-zinc-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista en cuadrícula de tarjetas (por defecto)"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white dark:bg-zinc-900 text-teal-700 dark:text-teal-300 shadow-xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Vista en lista / tabla"
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white dark:bg-zinc-900 text-teal-700 dark:text-teal-300 shadow-xs font-bold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <List size={15} />
                </button>
              </div>
            </div>

          </div>

          {/* Status Segment Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 no-scrollbar pt-1 border-t border-slate-100 dark:border-zinc-800">
            <span className="text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
              <Filter size={11} /> Estado:
            </span>
            {[
              { id: 'ALL', label: `Todos (${products.length})` },
              { id: 'AVAILABLE', label: 'Disponibles' },
              { id: 'LOW', label: `Stock Bajo (${stats.lowStockCount})` },
              { id: 'OUT', label: `Agotados (${stats.outOfStockCount})` },
              { id: 'KITS', label: `Combos / Kits (${stats.kitsCount})` }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStockFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                  stockFilter === tab.id
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            4. MAIN PRODUCTS DISPLAY: GRID CARDS (DEFAULT) OR TABLE
           ═════════════════════════════════════════════════════════ */}
        {loading ? (
          <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-16 flex flex-col items-center justify-center text-center shadow-xs">
            <div className="w-10 h-10 rounded-full border-3 border-teal-700 border-t-transparent animate-spin mb-3" />
            <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
              Cargando catálogo maestro de productos…
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-8 shadow-xs">
            <EmptyState
              icon={Package}
              title="Sin productos encontrados"
              description={
                search || selectedCategory !== 'ALL' || stockFilter !== 'ALL'
                  ? 'No hay productos que coincidan con la búsqueda o filtros aplicados.'
                  : 'Empieza registrando los artículos de tu inventario para facturar y controlar stock.'
              }
              action={
                search || selectedCategory !== 'ALL' || stockFilter !== 'ALL' ? (
                  <button
                    onClick={() => {
                      setSearch('')
                      setSelectedCategory('ALL')
                      setStockFilter('ALL')
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-semibold text-xs cursor-pointer hover:bg-slate-200"
                  >
                    Restablecer filtros
                  </button>
                ) : (
                  <button
                    onClick={() => navigate('/productos/nuevo')}
                    className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-teal-600/25 cursor-pointer"
                  >
                    <Plus size={15} /> Registrar Producto
                  </button>
                )
              }
            />
          </div>
        ) : viewMode === 'grid' ? (
          /* ═════════════════════════════════════════════════════════
              VISTA CUADRÍCULA: TARJETAS VERTICALES SENIOR ENTERPRISE
             ═════════════════════════════════════════════════════════ */
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3 gap-4 sm:gap-5">
              {paginatedProducts.map((p, idx) => {
                const stock = Number(p.stock) || 0
                const minStock = Number(p.min_stock ?? 5) || 0
                const isOutOfStock = stock <= 0
                const isLowStock = stock > 0 && stock <= minStock
                const marginPct =
                  p.cost_price > 0 && p.sale_price > p.cost_price
                    ? Math.round(((p.sale_price - p.cost_price) / p.cost_price) * 100)
                    : null
                const cat = catName(p.category_id)
                const sup = supName(p.supplier_id)
                const stockRatio = isOutOfStock ? 0 : Math.min(100, Math.max(15, Math.round((stock / Math.max(minStock * 2, 20)) * 100)))

                // Formatted price tokens
                const salePriceNum = Number(p.sale_price) || 0
                const intPart = Math.floor(salePriceNum).toLocaleString('es-PE')
                const decPart = (salePriceNum % 1).toFixed(2).substring(2)

                return (
                  <div
                    key={p.id}
                    className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.03),0_6px_16px_rgba(0,0,0,0.02)] hover:shadow-[0_12px_28px_-4px_rgba(0,0,0,0.08),0_4px_10px_-2px_rgba(0,0,0,0.02)] hover:border-teal-500/40 dark:hover:border-teal-500/30 hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between group overflow-hidden"
                  >
                    <div>
                      {/* ─── LIENZO FOTOGRÁFICO INTEGRADO CON BADGES FLOTANTES ─── */}
                      <div className="relative w-full h-52 bg-gradient-to-b from-slate-50/70 via-slate-50/30 to-white dark:from-zinc-900/60 dark:via-zinc-900/30 dark:to-transparent p-4 flex items-center justify-center overflow-hidden border-b border-slate-100/80 dark:border-zinc-800/60">
                        {/* Badges Flotantes: SKU & Combo */}
                        <div className="absolute top-3 left-3 z-10 flex flex-col gap-1 items-start">
                          <span className="font-mono text-[10.5px] font-bold text-slate-700 dark:text-zinc-300 bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md border border-slate-200/80 dark:border-zinc-700 px-2.5 py-1 rounded-lg shadow-xs tracking-wide">
                            {p.sku || `PROD-000${idx + 1}`}
                          </span>
                          {p.is_kit && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#5550F2] text-white shadow-xs tracking-wider">
                              COMBO / KIT
                            </span>
                          )}
                        </div>

                        {/* Badge Flotante: Estado de Inventario */}
                        <div className="absolute top-3 right-3 z-10">
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold backdrop-blur-md shadow-xs ${
                              isOutOfStock
                                ? 'bg-rose-50/95 text-rose-700 border border-rose-200 dark:bg-rose-950/80 dark:text-rose-400 dark:border-rose-900/50'
                                : isLowStock
                                ? 'bg-amber-50/95 text-amber-700 border border-amber-200 dark:bg-amber-950/80 dark:text-amber-400 dark:border-amber-900/50'
                                : 'bg-emerald-50/95 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-400 dark:border-emerald-900/50'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOutOfStock ? 'bg-rose-500' : isLowStock ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                              }`}
                            />
                            <span>{isOutOfStock ? 'Agotado' : isLowStock ? 'Stock Bajo' : 'Disponible'}</span>
                          </span>
                        </div>

                        {/* Fotografía de Alta Definición */}
                        <div
                          onClick={() => openLightbox(p)}
                          className={`w-full h-full flex items-center justify-center p-2 ${
                            p.image_url ? 'cursor-pointer' : ''
                          }`}
                          title={p.image_url ? 'Click para ampliar fotografía en alta resolución' : ''}
                        >
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.name}
                              className="max-h-full max-w-full object-contain drop-shadow-xs transition-transform duration-300 ease-out group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-slate-300 dark:text-zinc-600">
                              <ImageOff size={36} strokeWidth={1.5} />
                              <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 mt-1">
                                Sin fotografía
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Botón Flotante de Zoom al Pasar el Cursor */}
                        {p.image_url && (
                          <div className="absolute bottom-2.5 right-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                openLightbox(p)
                              }}
                              className="w-8 h-8 rounded-lg bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:text-teal-800 flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                              title="Ampliar imagen"
                            >
                              <Eye size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* ─── CUERPO DE LA TARJETA: JERARQUÍA SENIOR ─── */}
                      <div className="p-4 sm:p-5 space-y-3">
                        {/* Categoría & Proveedor */}
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider truncate">
                          <span className="truncate">{cat}</span>
                          <span className="text-slate-300 dark:text-zinc-600">·</span>
                          <span className="truncate text-slate-500 dark:text-zinc-400 font-medium">{sup}</span>
                        </div>

                        {/* Título del Artículo */}
                        <h3
                          onClick={() => navigate(`/productos/editar/${p.id}`)}
                          className="font-bold text-slate-900 dark:text-white text-base leading-snug line-clamp-2 min-h-[44px] hover:text-teal-800 dark:hover:text-blue-400 transition-colors cursor-pointer"
                          title={p.name}
                        >
                          {p.name}
                        </h3>

                        {/* Módulo de Existencias & Almacén (Enterprise Grade) */}
                        <div className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-zinc-800/40 border border-slate-100 dark:border-zinc-800/80 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1.5">
                              <Boxes size={13} className="text-slate-400" />
                              <span>Existencias físicas:</span>
                            </span>
                            <span
                              className={`font-mono font-bold text-xs sm:text-sm ${
                                isOutOfStock
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isLowStock
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {stock} <span className="text-[11px] font-medium text-slate-400 font-sans">{p.unit || 'uds.'}</span>
                            </span>
                          </div>

                          {/* Barra de Proporción de Stock */}
                          <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-zinc-700/80 overflow-hidden">
                            <div
                              style={{ width: `${stockRatio}%` }}
                              className={`h-full rounded-full transition-all duration-300 ${
                                isOutOfStock
                                  ? 'bg-rose-500'
                                  : isLowStock
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ─── BLOQUE COMERCIAL & ACCIONES: ACABADO PROFESIONAL ─── */}
                    <div className="px-5 py-3.5 bg-slate-50/60 dark:bg-zinc-800/30 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-baseline font-sans text-slate-900 dark:text-white leading-none">
                          <span className="text-sm font-bold mr-1 text-slate-600 dark:text-zinc-400">S/</span>
                          <span className="text-xl sm:text-2xl font-bold tracking-tight">{intPart}</span>
                          <span className="text-xs font-bold self-start ml-0.5">{decPart}</span>
                        </div>
                        {marginPct !== null && (
                          <span className="inline-flex items-center text-[10.5px] font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/40 px-2 py-0.5 rounded-md mt-1">
                            +{marginPct}% margen
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => navigate(`/productos/editar/${p.id}`)}
                          title="Editar producto"
                          className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 hover:border-teal-800 hover:bg-teal-800 text-slate-600 dark:text-zinc-300 hover:text-white dark:hover:text-white flex items-center justify-center transition-all cursor-pointer shadow-xs"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setConfirmDelete(p)}
                          title="Eliminar producto"
                          className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 hover:border-rose-200 hover:bg-rose-50 text-slate-400 hover:text-rose-600 dark:hover:bg-rose-950/20 dark:hover:text-rose-400 flex items-center justify-center transition-all cursor-pointer shadow-xs"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-slate-500">
                <span>
                  Mostrando {((currentPage - 1) * pageSize) + 1} a {Math.min(currentPage * pageSize, filtered.length)} de {filtered.length} productos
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
          /* ═════════════════════════════════════════════════════════
              VISTA LISTADO: FILAS HORIZONTALES ESTILO MERCADO LIBRE
             ═════════════════════════════════════════════════════════ */
          <div className="space-y-3.5">
            <div className="space-y-3">
              {paginatedProducts.map((p, idx) => {
                const stock = Number(p.stock) || 0
                const minStock = Number(p.min_stock ?? 5) || 0
                const isOutOfStock = stock <= 0
                const isLowStock = stock > 0 && stock <= minStock
                const marginPct =
                  p.cost_price > 0 && p.sale_price > p.cost_price
                    ? Math.round(((p.sale_price - p.cost_price) / p.cost_price) * 100)
                    : null
                const cat = catName(p.category_id)
                const sup = supName(p.supplier_id)

                // Split price into integer and decimal like Mercado Libre
                const salePriceNum = Number(p.sale_price) || 0
                const intPart = Math.floor(salePriceNum).toLocaleString('es-PE')
                const decPart = (salePriceNum % 1).toFixed(2).substring(2)

                // Stock progress ratio
                const stockRatio = isOutOfStock ? 0 : Math.min(100, Math.max(15, Math.round((stock / Math.max(minStock * 2, 20)) * 100)))

                return (
                  <div
                    key={p.id}
                    className="module-surface bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/90 dark:border-zinc-800 hover:border-teal-800/50 hover:shadow-[0_10px_28px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 transition-all duration-200 p-3.5 sm:p-5 flex flex-col md:flex-row gap-3.5 sm:gap-6 items-start md:items-center justify-between group overflow-hidden"
                  >
                    {/* Contenedor flexible responsivo: fila en móvil y desktop */}
                    <div className="flex flex-row gap-3 sm:gap-5 items-start sm:items-center flex-1 min-w-0 w-full">
                      {/* ─── COLUMNA 1: FOTO DEL ARTÍCULO (MÓVIL COMPACTA) ─── */}
                      <div className="w-20 h-20 sm:w-28 sm:h-28 md:w-44 md:h-44 shrink-0 rounded-xl bg-gradient-to-b from-slate-50/70 to-white dark:from-zinc-900 dark:to-zinc-900/60 border border-slate-100 dark:border-zinc-800 flex items-center justify-center p-1.5 sm:p-3 relative overflow-hidden">
                        {/* Floating SKU pill */}
                        <div className="absolute top-1 sm:top-2.5 left-1 sm:left-2.5 z-10">
                          <span className="font-mono text-[9px] sm:text-[10.5px] font-bold text-slate-700 dark:text-zinc-300 bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md border border-slate-200/90 dark:border-zinc-700 px-1.5 sm:px-2 py-0.5 rounded-md shadow-xs">
                            {p.sku || `PROD-000${idx + 1}`}
                          </span>
                        </div>

                        {/* Floating zoom eye on hover */}
                        {p.image_url && (
                          <button
                            type="button"
                            onClick={() => openLightbox(p)}
                            className="hidden sm:flex absolute bottom-2.5 right-2.5 z-10 w-7 h-7 rounded-lg bg-white/95 dark:bg-zinc-800/95 backdrop-blur-md border border-slate-200 dark:border-zinc-700 text-slate-500 hover:text-teal-800 items-center justify-center shadow-xs opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            title="Ampliar imagen"
                          >
                            <Eye size={13} />
                          </button>
                        )}

                        {/* Product Image */}
                        <div
                          onClick={() => openLightbox(p)}
                          className={`w-full h-full flex items-center justify-center ${p.image_url ? 'cursor-pointer' : ''}`}
                        >
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.name}
                              className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-slate-300 dark:text-zinc-600">
                              <ImageOff size={22} strokeWidth={1.5} />
                              <span className="hidden sm:inline text-[10px] font-medium text-slate-400 dark:text-zinc-500 mt-1">
                                Sin foto
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* ─── COLUMNA 2: DETALLES CENTRALES ─── */}
                      <div className="flex-1 min-w-0 space-y-1 sm:space-y-2">
                        {/* Categoría & Proveedor & Combo/Kit */}
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-wider truncate">
                            {cat}
                          </span>
                          <span className="text-slate-300 dark:text-zinc-600">·</span>
                          <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider truncate">
                            {sup}
                          </span>
                          {p.is_kit && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-[#5550F2] text-white shadow-xs tracking-wide">
                              KIT
                            </span>
                          )}
                        </div>

                        {/* Título del Producto */}
                        <h3
                          onClick={() => navigate(`/productos/editar/${p.id}`)}
                          className="font-bold text-slate-900 dark:text-white text-sm sm:text-lg leading-snug hover:text-teal-800 dark:hover:text-blue-400 transition-colors cursor-pointer line-clamp-2"
                          title={p.name}
                        >
                          {p.name}
                        </h3>

                        {/* Estado de Stock (Badge con Dot) */}
                        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-bold ${
                              isOutOfStock
                                ? 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/40'
                                : isLowStock
                                ? 'bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900/40'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/40'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOutOfStock ? 'bg-rose-500' : isLowStock ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                              }`}
                            />
                            <span>{isOutOfStock ? 'Agotado' : isLowStock ? 'Stock Bajo' : 'Disponible'}</span>
                          </span>

                          <span className="text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 font-medium">
                            Stock: <strong className="font-mono text-slate-900 dark:text-white font-bold">{stock} {p.unit || 'uds.'}</strong>
                          </span>
                        </div>

                        {/* Barra de Salud de Stock */}
                        <div className="w-full max-w-xs space-y-1 pt-0.5">
                          <div className="w-full h-1 sm:h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              style={{ width: `${stockRatio}%` }}
                              className={`h-full rounded-full transition-all duration-300 ${
                                isOutOfStock
                                  ? 'bg-rose-500'
                                  : isLowStock
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ─── COLUMNA 3: BLOQUE COMERCIAL & ACCIONES (MERCADO LIBRE) ─── */}
                    <div className="w-full md:w-64 shrink-0 flex flex-col justify-between items-start md:items-end text-left md:text-right pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-slate-100 dark:border-zinc-800 md:pl-6 space-y-3">
                      {/* Precio Mercado Libre */}
                      <div>
                        <div className="flex items-baseline md:justify-end gap-1.5 flex-wrap">
                          <div className="flex items-baseline font-sans text-slate-900 dark:text-white leading-none">
                            <span className="text-sm font-semibold mr-1 text-slate-600 dark:text-zinc-400">S/</span>
                            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight">{intPart}</span>
                            <span className="text-xs font-bold self-start ml-0.5">{decPart}</span>
                          </div>

                          {marginPct !== null && (
                            <span className="inline-flex items-center text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/40 px-2 py-0.5 rounded-md">
                              +{marginPct}% margen
                            </span>
                          )}
                        </div>

                        {Number(p.cost_price) > 0 && (
                          <p className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 mt-1">
                            Costo compra: {fmt(p.cost_price)}
                          </p>
                        )}
                      </div>

                      {/* Stock availability statement */}
                      <p className={`text-xs font-semibold ${
                        isOutOfStock ? 'text-rose-600 dark:text-rose-400' : isLowStock ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {isOutOfStock ? 'Requiere orden de reposición' : isLowStock ? '¡Últimas unidades en almacén!' : '✓ Stock para despacho inmediato'}
                      </p>

                      {/* Action buttons */}
                      <div className="flex items-center gap-2 w-full md:w-auto pt-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/productos/editar/${p.id}`)}
                          className="flex-1 md:flex-initial py-2 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-teal-600/20 transition-all cursor-pointer"
                        >
                          <Pencil size={13} strokeWidth={2.5} />
                          <span>Editar Ficha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDelete(p)}
                          title="Eliminar producto"
                          className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 hover:border-rose-200 transition-colors cursor-pointer shadow-xs"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 text-xs text-slate-500">
                <span>
                  Mostrando {((currentPage - 1) * pageSize) + 1} a {Math.min(currentPage * pageSize, filtered.length)} de {filtered.length} productos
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
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL: CONFIRMAR ELIMINACIÓN
           ═════════════════════════════════════════════════════════ */}
        {confirmDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
            <div className="module-surface relative w-full max-w-sm bg-white dark:bg-[#141417] rounded-3xl shadow-2xl border border-slate-200 dark:border-zinc-800 p-6 text-center space-y-4 animate-scale-in">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center mx-auto">
                <Trash2 size={22} />
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  ¿Eliminar a {confirmDelete.name}?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Se eliminará este artículo del catálogo. Sus ventas históricas permanecerán intactas para auditoría contable.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 font-semibold text-xs cursor-pointer hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer shadow-md shadow-red-500/20"
                >
                  {deleting ? 'Eliminando…' : 'Sí, Eliminar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL: LIGHTBOX / VISOR DE IMAGEN EN ALTA RESOLUCIÓN
           ═════════════════════════════════════════════════════════ */}
        {lightboxProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
            <div className="module-surface relative w-full max-w-xl bg-white dark:bg-[#141417] rounded-3xl shadow-2xl border border-slate-200 dark:border-zinc-800 p-6 flex flex-col items-center space-y-4 animate-scale-in">
              <div className="w-full flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800">
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">{lightboxProduct.name}</h4>
                  <span className="font-mono text-xs text-slate-400">{lightboxProduct.sku}</span>
                </div>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="w-full h-80 flex items-center justify-center overflow-hidden bg-slate-50 dark:bg-zinc-900 rounded-2xl p-4">
                <img
                  src={lightboxProduct.image_url}
                  alt={lightboxProduct.name}
                  style={{ transform: `scale(${zoomScale})` }}
                  className="max-h-full max-w-full object-contain transition-transform duration-200"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setZoomScale(prev => Math.max(0.75, prev - 0.25))}
                  className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50"
                  title="Reducir zoom"
                >
                  <ZoomOut size={16} />
                </button>
                <span className="text-xs font-mono font-bold text-slate-700 dark:text-zinc-300 px-2">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  onClick={() => setZoomScale(prev => Math.min(2.5, prev + 0.25))}
                  className="p-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50"
                  title="Aumentar zoom"
                >
                  <ZoomIn size={16} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Notificación flotante de escaneo rápido */}
        {scanToast && (
          <div className="fixed bottom-5 right-5 z-40 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold border border-slate-700 dark:border-slate-200 animate-slide-up">
            <ScanBarcode size={16} className="text-indigo-400 dark:text-indigo-600 shrink-0" />
            <span>{scanToast}</span>
            <button
              type="button"
              onClick={() => setScanToast('')}
              className="ml-2 text-slate-400 hover:text-white dark:hover:text-slate-900 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Modal de Escáner de Código de Barras con Cámara */}
        <BarcodeScannerModal
          isOpen={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScan={handleBarcodeScanned}
          title="Búsqueda Rápida por Código de Barras"
          subtitle="Apunta la cámara al producto para filtrarlo al instante en el catálogo"
        />

      </div>
    </AppLayout>
  )
}
