import { useMemo, useState } from 'react'
import { LayoutGrid, List, Package, Plus, ScanBarcode, Search, SearchX, X } from 'lucide-react'

export function ProductImage({ product }) {
  const [failed, setFailed] = useState(null)
  return product?.image_url && product.image_url !== failed
    ? <img src={product.image_url} alt="" loading="lazy" onError={() => setFailed(product.image_url)} />
    : <Package size={32} strokeWidth={1.4} aria-hidden />
}

export default function PosCatalog({ products, categories, quantities, loading, searchRef, query = '', setQuery, onAdd, onScan, fmt }) {
  const [category, setCategory] = useState('ALL')
  const [available, setAvailable] = useState(false)
  const [list, setList] = useState(false)
  const search = query.trim().toLowerCase()
  const visible = useMemo(() => products.filter(p =>
    (category === 'ALL' || p.category_id === category) &&
    (!available || Number(p.stock) > 0) &&
    (!search || [p.name, p.sku, p.barcode, p.category].some(value => String(value ?? '').toLowerCase().includes(search)))
  ), [products, category, available, search])

  const addMatch = e => {
    if (e.key !== 'Enter' || !search) return
    e.preventDefault()
    const match = visible.find(p => [p.sku, p.barcode].some(code => String(code ?? '').toLowerCase() === search)) || visible[0]
    if (match && onAdd(match)) setQuery('')
  }

  return (
    <section className="pos-catalog" aria-label="Catálogo de productos">
      <div className="pos-tools">
        <div className="pos-search">
          <Search size={18} />
          <input ref={searchRef} aria-label="Buscar productos" placeholder="Buscar por nombre, SKU o código de barras"
            value={query} onChange={e => setQuery(e.target.value)} onKeyDown={addMatch} />
          {query ? <button aria-label="Borrar búsqueda" onClick={() => { setQuery(''); searchRef.current.focus() }}><X size={16} /></button> : <kbd>F3</kbd>}
        </div>
        <button className="pos-scan" onClick={onScan} aria-label="Escanear código de barras" title="Escanear (F4)">
          <ScanBarcode size={18} /><span>Escanear</span><kbd>F4</kbd>
        </button>
      </div>
      <div className="pos-categories" aria-label="Categorías">
        {[{ id: 'ALL', name: 'Todos' }, ...categories].map(c => (
          <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>
        ))}
      </div>
      <div className="pos-row pos-catalog-title">
        <h2>Catálogo <span className="pos-count">{visible.length}</span></h2>
        <label><input type="checkbox" checked={available} onChange={e => setAvailable(e.target.checked)} />Solo disponibles</label>
        <div className="pos-switch">
          <button aria-label="Vista en cuadrícula" aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={16} /></button>
          <button aria-label="Vista en lista" aria-pressed={list} onClick={() => setList(true)}><List size={17} /></button>
        </div>
      </div>
      {loading && !products.length ? <p className="pos-empty" role="status">Cargando catálogo…</p> :
        !visible.length ? (
          <div className="pos-empty">
            <SearchX size={28} /><strong>{products.length ? 'Sin coincidencias' : 'No hay productos disponibles'}</strong>
            {!!products.length && <button className="pos-link" onClick={() => { setQuery(''); setCategory('ALL'); setAvailable(false) }}>Limpiar filtros</button>}
          </div>
        ) : (
          <div className={list ? 'pos-products pos-list' : 'pos-products'} key={category + ':' + search + ':' + available}>
            {visible.map(p => {
              const stock = Number(p.stock) || 0
              const qty = quantities.get(p.id) || 0
              const exhausted = stock <= qty
              return (
                <button key={p.id} className="pos-product" onClick={() => onAdd(p)} disabled={exhausted}
                  data-selected={qty > 0} title={p.name + (exhausted ? ' · Sin unidades disponibles' : '')}>
                  <span className="pos-picture"><ProductImage product={p} /></span>
                  <span className="pos-stock" data-level={stock <= 0 ? 'none' : stock <= (p.min_stock ?? 5) ? 'low' : 'ok'}>
                    {stock <= 0 ? 'Agotado' : stock + ' disp.'}
                  </span>
                  <span className="pos-description">
                    <strong>{p.name}</strong>
                    <small>{p.sku || p.barcode || 'Sin código'}</small>
                  </span>
                  <span className="pos-price">{fmt(p.sale_price)}</span>
                  <span className="pos-add">{qty ? <>{qty}×</> : <Plus size={17} />}</span>
                </button>
              )
            })}
          </div>
        )}
    </section>
  )
}
