import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Plus, Trash2, Check, FileText, User, Phone,
  Calendar, Minus, AlertCircle, Package
} from 'lucide-react'
import AppLayout from '../components/layout/AppLayout'
import CustomSelect from '../components/ui/CustomSelect'
import { quotesService } from '../services/quotesService'
import { productsService } from '../services/productsService'
import { clientsService } from '../services/clientsService'
import { useAuth } from '../context/AuthContext'

const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function defaultValidUntil() {
  const d = new Date()
  d.setDate(d.getDate() + 7)
  return d.toISOString().slice(0, 10)
}

export default function NewQuote() {
  const { id } = useParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()

  const [products, setProducts] = useState([])
  const [clients, setClients] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [selectedClientId, setSelectedClientId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientDocument, setClientDocument] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [validUntil, setValidUntil] = useState(defaultValidUntil)
  const [discount, setDiscount] = useState('0')
  const [notes, setNotes] = useState('Precios incluyen IGV. Validez de oferta sujeta a stock.')
  const [items, setItems] = useState([{ product_id: '', quantity: 1, unit_price: 0 }])

  useEffect(() => {
    Promise.all([
      productsService.list().catch(() => []),
      clientsService.list().catch(() => []),
    ]).then(([pList, cList]) => {
      setProducts(pList || [])
      setClients(cList || [])
    })
  }, [])

  useEffect(() => {
    if (!isEditing || !id) return
    quotesService.list().then((list) => {
      const found = (list || []).find((q) => String(q.id) === String(id))
      if (found) {
        setSelectedClientId(found.client_id || '')
        setClientName(found.client_name || '')
        setClientDocument(found.client_document || '')
        setClientPhone(found.client_phone || '')
        setValidUntil(found.valid_until || defaultValidUntil())
        setDiscount(String(found.discount || 0))
        setNotes(found.notes || '')
        setItems(
          found.items?.length
            ? found.items.map((it) => ({
                product_id: it.product_id || '',
                quantity: Number(it.quantity) || 1,
                unit_price: Number(it.unit_price ?? it.price) || 0,
              }))
            : [{ product_id: '', quantity: 1, unit_price: 0 }]
        )
      }
    }).catch(() => {})
  }, [id, isEditing])

  const handleSelectClient = (cid) => {
    setSelectedClientId(cid)
    if (!cid) return
    const c = clients.find((item) => String(item.id) === String(cid))
    if (c) {
      setClientName(c.name || '')
      setClientDocument(c.ruc || c.dni || c.document_number || '')
      setClientPhone(c.phone || '')
    }
  }

  const updateItem = (idx, patch) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
  }

  const handleSelectProduct = (idx, pid) => {
    const p = products.find((item) => String(item.id) === String(pid))
    updateItem(idx, {
      product_id: pid,
      unit_price: p ? Number(p.sale_price ?? p.price) || 0 : 0,
    })
  }

  const addItem = () => setItems((prev) => [...prev, { product_id: '', quantity: 1, unit_price: 0 }])
  const removeItem = (idx) => {
    if (items.length <= 1) return
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const subtotal = useMemo(
    () => items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0),
    [items]
  )
  const total = Math.max(subtotal - (Number(discount) || 0), 0)

  const handleSubmit = async (e) => {
    if (e?.preventDefault) e.preventDefault()
    setError('')

    if (!clientName.trim()) {
      setError('Ingresa el nombre o razón social del cliente.')
      return
    }
    const validItems = items.filter((it) => it.product_id && Number(it.quantity) > 0)
    if (validItems.length === 0) {
      setError('Agrega al menos un producto a la cotización.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        client_id: selectedClientId || null,
        client_name: clientName.trim(),
        client_document: clientDocument.trim(),
        client_phone: clientPhone.trim(),
        valid_until: validUntil,
        discount: Number(discount) || 0,
        subtotal,
        total,
        notes: notes.trim(),
        items: validItems.map((it) => {
          const p = products.find((pr) => String(pr.id) === String(it.product_id))
          return {
            product_id: it.product_id,
            product_name: p?.name || 'Producto',
            quantity: Number(it.quantity) || 1,
            unit_price: Number(it.unit_price) || 0,
          }
        }),
        ...(user?.id ? { user_id: user.id } : {}),
      }

      if (isEditing) {
        await quotesService.update(id, payload)
      } else {
        await quotesService.createQuote(payload)
      }
      navigate('/cotizaciones')
    } catch (err) {
      setError(err.message || 'No se pudo guardar la cotización.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppLayout title={isEditing ? 'Editar Cotización' : 'Nueva Cotización'}>
      <div className="max-w-5xl mx-auto space-y-4 pb-28 lg:pb-10 animate-fade-in">

        {/* Header */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-3.5 sm:p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/cotizaciones')}
              className="w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-slate-600 dark:text-zinc-200 shrink-0 cursor-pointer"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <span>MÓDULO COMERCIAL</span>
                <span>/</span>
                <span className="text-[#1A5BE8] dark:text-blue-400">PROFORMA</span>
              </div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                {isEditing ? 'Editar Cotización' : 'Nueva Cotización / Proforma'}
              </h1>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/cotizaciones')}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1A5BE8] to-[#1342B2] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Check size={15} />
              <span>{saving ? 'Guardando…' : (isEditing ? 'Guardar Cambios' : 'Emitir Cotización')}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Cliente & Vigencia */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-zinc-800">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-2">
              <User size={14} className="text-[#1A5BE8]" />
              Datos del Cliente y Vigencia
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                Seleccionar Cliente Registrado (Opcional)
              </label>
              <CustomSelect
                placeholder="Buscar cliente o escribir abajo…"
                value={selectedClientId}
                onChange={(e) => handleSelectClient(e.target.value)}
                options={[
                  { value: '', label: 'Ingreso manual / Nuevo cliente' },
                  ...clients.map((c) => ({
                    value: c.id,
                    label: c.name,
                    sublabel: c.ruc || c.dni || c.phone || 'Cliente registrado',
                  })),
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                Válida hasta *
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/60 text-xs sm:text-sm font-medium text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                Nombre / Razón Social *
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ej. Juan Pérez o Empresa SAC"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/60 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">DNI / RUC</label>
                <input
                  type="text"
                  value={clientDocument}
                  onChange={(e) => setClientDocument(e.target.value)}
                  placeholder="Opcional"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/60 text-xs sm:text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">WhatsApp / Telf.</label>
                <input
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="987654321"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/60 text-xs sm:text-sm font-mono text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Productos a Cotizar */}
        <div className="bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100 dark:border-zinc-800">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-2">
              <Package size={14} className="text-[#1A5BE8] shrink-0" />
              <span>Productos Cotizados (No descuenta stock)</span>
            </h2>
            <button
              type="button"
              onClick={addItem}
              className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-xl bg-[#1A5BE8] hover:bg-[#1342B2] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus size={14} /> Agregar Producto
            </button>
          </div>

          <div className="space-y-3">
            {items.map((it, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <div className="md:col-span-6">
                  <div className="flex items-center justify-between md:hidden mb-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Producto #{idx + 1}</label>
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => removeItem(idx)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      title="Quitar producto"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <CustomSelect
                    placeholder="Selecciona un producto…"
                    value={it.product_id}
                    onChange={(e) => handleSelectProduct(idx, e.target.value)}
                    options={products.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: `SKU: ${p.sku} · S/ ${Number(p.sale_price ?? p.price ?? 0).toFixed(2)}`,
                      badge: `${p.stock ?? 0} disp.`,
                    }))}
                  />
                </div>

                <div className="grid grid-cols-3 md:col-span-5 gap-2 items-end">
                  <div>
                    <label className="block md:hidden text-[10px] font-bold text-slate-400 uppercase mb-1">Cant.</label>
                    <div className="flex items-center h-9 border border-slate-200 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-800 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateItem(idx, { quantity: Math.max(1, Number(it.quantity || 1) - 1) })}
                        className="px-2 h-full text-slate-500 hover:text-slate-900 cursor-pointer flex items-center justify-center"
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={it.quantity}
                        onChange={(e) => updateItem(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full text-center text-xs font-mono font-bold bg-transparent outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateItem(idx, { quantity: Number(it.quantity || 1) + 1 })}
                        className="px-2 h-full text-slate-500 hover:text-slate-900 cursor-pointer flex items-center justify-center"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block md:hidden text-[10px] font-bold text-slate-400 uppercase mb-1">P. Unit.</label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-400 pointer-events-none">S/</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.unit_price}
                        onChange={(e) => updateItem(idx, { unit_price: e.target.value })}
                        className="w-full h-9 pl-7 pr-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono font-bold text-right outline-none focus:border-[#1A5BE8]"
                      />
                    </div>
                  </div>

                  <div className="text-right flex flex-col justify-end h-full">
                    <label className="block md:hidden text-[10px] font-bold text-slate-400 uppercase mb-1">Subtotal</label>
                    <div className="h-9 flex items-center justify-end">
                      <span className="font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white">
                        {fmt((Number(it.quantity) || 0) * (Number(it.unit_price) || 0))}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="hidden md:flex md:col-span-1 justify-end">
                  <button
                    type="button"
                    disabled={items.length <= 1}
                    onClick={() => removeItem(idx)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Condiciones & Totales */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 shadow-xs">
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5">
              Condiciones Comerciales / Observaciones
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Entrega inmediata, forma de pago, garantía…"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-800/60 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[#1A5BE8]"
            />
          </div>

          <div className="md:col-span-5 bg-white dark:bg-[#141417] rounded-2xl border border-slate-200/80 dark:border-zinc-800 p-4 shadow-xs space-y-2.5">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Subtotal:</span>
              <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">{fmt(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Descuento (S/):</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-24 px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-right font-mono font-bold text-xs outline-none"
              />
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex justify-between items-center">
              <span className="text-xs font-extrabold uppercase text-slate-700 dark:text-zinc-200">Total Proforma</span>
              <span className="text-xl font-black font-mono text-[#1A5BE8] dark:text-blue-400">{fmt(total)}</span>
            </div>
          </div>
        </div>

        {/* Sticky Mobile Bottom Bar */}
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#141417]/95 backdrop-blur-md p-3 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 shadow-lg">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Cotizado</span>
            <span className="text-base font-black font-mono text-[#1A5BE8] dark:text-blue-400">{fmt(total)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/cotizaciones')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="px-4 py-2 rounded-xl bg-[#1A5BE8] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check size={14} />
              <span>{saving ? 'Guardando…' : 'Emitir'}</span>
            </button>
          </div>
        </div>

      </div>
    </AppLayout>
  )
}
