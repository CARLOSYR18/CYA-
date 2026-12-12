import { getAccountScope, requireCompany } from '../lib/companyContext'
import {
  Plus, Trash2, ShoppingCart, User, Check, FileText, ChevronDown, Minus, Search, X, Zap,
  ScanBarcode, Lock, Unlock, LayoutGrid, UserRound, ShoppingBag, Pencil, ArrowLeft
} from 'lucide-react'
import PosCatalog, { ProductImage } from '../components/PosCatalog'
import PosPayment from '../components/PosPayment'
import Modal from '../components/ui/Modal'
import './NewSale.css'
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import AppLayout from '../components/layout/AppLayout'

import PaymentQrModal from '../components/PaymentQrModal'
import ReceiptModal from '../components/Receipt'
import BarcodeScannerModal from '../components/ui/BarcodeScannerModal'
import { useFormLeaveGuard } from '../hooks/useFormLeaveGuard'
import { useBarcodeGun } from '../hooks/useBarcodeGun'
import { playScanSuccess, playScanError } from '../utils/audioFeedback'
import { salesService } from '../services/salesService'
import { productsService } from '../services/productsService'
import { categoriesService } from '../services/categoriesService'
import { clientsService } from '../services/clientsService'
import { usersService } from '../services/usersService'
import { companySettingsService } from '../services/companySettingsService'
import { paymentMethodsService } from '../services/paymentMethodsService'
import { useAuth } from '../context/AuthContext'
import { getDisplayUserName } from '../lib/userDisplay'

import { getShiftStatus, reopenShift, getTodayDateStr } from '../lib/cashShift'

const fmt = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const generateIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `sale-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

const documents = [['BOLETA', 'Boleta', 'B001'], ['FACTURA', 'Factura', 'F001'], ['NOTA', 'Nota', 'NV01']]

export default function NewSale() {
  const formAccount = getAccountScope()
  const navigate = useNavigate()
  const { user } = useAuth()
  const idempotencyKeyRef = useRef(generateIdempotencyKey())

  // Backend Data
  const [products, setProducts] = useState(() => productsService.getCached?.() || [])
  const [categories, setCategories] = useState(() => categoriesService.getCached?.() || [])
  const [clients, setClients] = useState([])
  const [sellers, setSellers] = useState([])
  const [company, setCompany] = useState(null)
  const [loadingData, setLoadingData] = useState(true)
  const [editClient, setEditClient] = useState(false)
  const [editNotes, setEditNotes] = useState(false)
  const [showCart, setShowCart] = useState(false)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const searchRef = useRef(null)
  const linesRef = useRef(null)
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

  // Document Type & Series
  const [docType, setDocType] = useState('BOLETA') // 'BOLETA' | 'FACTURA' | 'NOTA'
  const serie = documents.find(([type]) => type === docType)[2]
  const orderType = 'COMPRA VENTA'
  const [purchaseOrder, setPurchaseOrder] = useState('')
  const [sellerName, setSellerName] = useState(user?.full_name || user?.email || '')

  // Customer Data (Separated cleanly for senior enterprise ERP)
  const [clientName, setClientName] = useState('')
  const [clientDoc, setClientDoc] = useState('')
  const [clientContactPhone, setClientContactPhone] = useState('')
  const [selectedClientId, setSelectedClientId] = useState('')

  const [items, setItems] = useState([])
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const quantities = useMemo(() => new Map(items.map(it => [it.product_id, Number(it.quantity) || 0])), [items])

  const [clientPickerOpen, setClientPickerOpen] = useState(false)
  const [clientPickerSearch, setClientPickerSearch] = useState('')

  const [sellerPickerOpen, setSellerPickerOpen] = useState(false)

  // ─── Barcode Scanner States ───
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scanToast, setScanToast] = useState('')


  // Payment & Terms
  const [paymentStatus, setPaymentStatus] = useState('pagado') // 'pagado' | 'pendiente'
  const [paymentMethod, setPaymentMethod] = useState('efectivo') // 'efectivo' | 'yape' | 'plin' | 'transferencia' | 'tarjeta'
  const [paymentConfig, setPaymentConfig] = useState(null)
  const [showQrModal, setShowQrModal] = useState(false)
  const [cashReceived, setCashReceived] = useState('')

  const [dueDate, setDueDate] = useState('')
  const [notes, setNotes] = useState('')
  const [discount, setDiscount] = useState('')

  // Processing Animation & Modal States
  const [isProcessing, setIsProcessing] = useState(false)
  const [processingStep, setProcessingStep] = useState(0) // 0: idle, 1: stock check, 2: creating, 3: completed
  const [createdSale, setCreatedSale] = useState(null)
  const [error, setError] = useState('')

  // Detección de cambios sin guardar en el formulario de venta
  const isDirty = useMemo(() => {
    if (isProcessing || createdSale) return false
    const hasClient = Boolean(clientName.trim() || clientDoc.trim() || clientContactPhone.trim() || selectedClientId)
    const hasItems = items.some(
      (it) => it.product_id || (it.unit_price !== '' && Number(it.unit_price) > 0) || Number(it.quantity) > 1
    )
    const hasExtra = Boolean(purchaseOrder.trim() || cashReceived.trim() || notes.trim() || discount)
    return hasClient || hasItems || hasExtra
  }, [isProcessing, createdSale, clientName, clientDoc, clientContactPhone, selectedClientId, items, purchaseOrder, cashReceived, notes, discount])

  const { requestLeave, DiscardModalComponent, showDiscardModal } = useFormLeaveGuard({
    isDirty,
    defaultRedirectUrl: '/ventas',
    modalTitle: '¿Descartar emisión de comprobante?',
    modalDescription: 'Tienes datos de cliente o productos agregados a este comprobante. Si sales ahora, la información ingresada se perderá.'
  })

  const openClients = () => {
    setClientPickerSearch('')
    setClientPickerOpen(true)
  }

  const handleDocTypeChange = type => {
    setDocType(type)
    setError('')
    if (type === 'FACTURA' && clientName.toUpperCase() === 'CLIENTE GENERAL') {
      setClientName('')
      setClientDoc('')
      setClientContactPhone('')
      setSelectedClientId('')
    }
  }

  const handleQuickClient = () => {
    if (docType === 'FACTURA') return openClients()
    setClientName('CLIENTE GENERAL')
    setClientDoc('00000000')
    setClientContactPhone('')
    setSelectedClientId('')
    setEditClient(false)
    setError('')
  }

  // Load initial catalog data
  useEffect(() => {
    async function init() {
      setLoadingData(true)
      try {
        const [p, cats, c, u, comp] = await Promise.all([
          productsService.list().catch(() => []),
          categoriesService.list().catch(() => []),
          clientsService.list().catch(() => []),
          usersService.list().catch(() => []),
          companySettingsService.get().catch(() => null)
        ])
        setProducts(p || [])
        setCategories(cats || [])
        setClients(c || [])
        setSellers(u || [])
        setCompany(comp || null)
      } finally {
        setLoadingData(false)
      }
    }
    init()

    setPaymentConfig(paymentMethodsService.get())
    const handleUpdate = (e) => setPaymentConfig(e.detail)
    window.addEventListener('cya-payment-methods-updated', handleUpdate)
    return () => window.removeEventListener('cya-payment-methods-updated', handleUpdate)
  }, [])

  // Auto-fill when selecting an existing client
  const handleClientSelect = (clientId) => {
    setSelectedClientId(clientId)
    setError('')
    setEditClient(false)
    if (!clientId) return
    const found = clients.find((c) => c.id === clientId)
    if (found) {
      setClientName(found.name || '')
      setClientDoc(found.ruc || found.dni || '')
      setClientContactPhone(found.phone || '')
    }
  }

  // Seller list
  const sellerOptions = useMemo(() => {
    const list = new Set()
    if (user?.full_name) list.add(user.full_name)
    if (user?.email) list.add(user.email)
    sellers.forEach((s) => {
      const name = s.full_name || s.email
      if (name) list.add(name)
    })
    return Array.from(list)
  }, [user, sellers])

  useEffect(() => {
    if (user && !sellerName) {
      setSellerName(user.full_name || user.email || '')
    }
  }, [user, sellerName])

  const focusCatalog = () => {
    setShowCart(false)
    requestAnimationFrame(() => {
      searchRef.current?.focus()
      searchRef.current?.select()
    })
  }

  const removeItemRow = idx => {
    setItems(prev => prev.filter((_, i) => i !== idx))
    setError('')
  }

  const updateItem = (idx, patch) => {
    setItems(prev => prev.map((item, i) => idx === i ? { ...item, ...patch } : item))
    setError('')
  }

  const addProductToCart = product => {
    const qty = quantities.get(product.id) || 0
    const stock = Number(product.stock) || 0
    if (qty + 1 > stock) {
      setScanToast('Sin más unidades disponibles de ' + product.name)
      return false
    }
    setError('')
    setItems(prev => prev.some(it => it.product_id === product.id)
      ? prev.map(it => it.product_id === product.id
        ? { ...it, quantity: Math.min(stock, (Number(it.quantity) || 0) + 1) } : it)
      : [...prev, { product_id: product.id, quantity: 1, unit_price: product.sale_price ?? '' }])
    requestAnimationFrame(() => {
      const target = linesRef.current?.children[items.findIndex(it => it.product_id === product.id)] || linesRef.current?.lastElementChild
      target?.scrollIntoView({ block: 'nearest' })
    })
    return true
  }

  const handleBarcodeScanned = scannedCode => {
    const code = String(scannedCode || '').trim().toLowerCase()
    if (!code) return
    const product = products.find(p => [p.sku, p.barcode, p.id].some(value => String(value ?? '').toLowerCase() === code))
    if (product && addProductToCart(product)) {
      setCatalogSearch('')
      playScanSuccess()
      setScanToast('Agregado · ' + product.name + ' · ' + fmt(product.sale_price))
    } else {
      playScanError()
      if (!product) setScanToast('Código no encontrado · ' + code)
    }
  }

  useEffect(() => {
    if (!scanToast) return
    const timer = setTimeout(() => setScanToast(''), 2800)
    return () => clearTimeout(timer)
  }, [scanToast])
  const busy = Boolean(isProcessing || createdSale || showQrModal || clientPickerOpen || sellerPickerOpen ||
    scannerOpen || confirmClear || showDiscardModal)
  useBarcodeGun(handleBarcodeScanned, { enabled: !busy })

  // Filtered clients for mobile bottom sheet picker
  const filteredPickerClients = useMemo(() => {
    if (!clientPickerSearch.trim()) return clients
    const q = clientPickerSearch.toLowerCase().trim()
    return clients.filter((c) => {
      const name = (c.name || '').toLowerCase()
      const doc = [c.ruc, c.dni, c.phone].join(' ').toLowerCase()
      return name.includes(q) || doc.includes(q)
    })
  }, [clients, clientPickerSearch])

  // Financial calculations
  const subtotal = useMemo(() => {
    return items.reduce((sum, it) => {
      const price = Number(it.unit_price) || 0
      const qty = Number(it.quantity) || 0
      return sum + price * qty
    }, 0)
  }, [items])

  const discountVal = Number(discount) || 0
  const total = useMemo(() => {
    return Math.max(subtotal - discountVal, 0)
  }, [subtotal, discountVal])

  const igvAmount = useMemo(() => {
    return total > 0 ? (total * 0.18) / 1.18 : 0
  }, [total])


  const totalUnits = useMemo(() => {
    return items.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0)
  }, [items])

  // Submit sale creation with visual animation and instant boleta modal
  const handleSubmit = useCallback(async (e) => {
    if (e && e.preventDefault) e.preventDefault()
    setError('')

    if (getShiftStatus(getTodayDateStr()).isClosed) {
      setError('El turno de caja de hoy ya fue cerrado. Abre un nuevo turno para emitir más comprobantes.')
      return
    }

    if (items.some(it => !(Number(it.quantity) > 0) || it.unit_price === '' || !(Number(it.unit_price) >= 0) ||
      (Number(it.unit_price) === 0 && Number(productById.get(it.product_id)?.sale_price) > 0))) {
      setError('Revisa la cantidad y el precio de cada producto.')
      return
    }
    if (discountVal < 0 || discountVal > subtotal) {
      setError('El descuento debe estar entre cero y el subtotal.')
      return
    }
    if (paymentStatus === 'pagado' && paymentMethod === 'efectivo' && cashReceived !== '' &&
      Math.round(Number(cashReceived) * 100) < Math.round(total * 100)) {
      setError('El efectivo recibido es menor que el total.')
      return
    }
    if (!clientName.trim()) {
      setEditClient(true)
      setError(
        docType === 'FACTURA'
          ? 'Por favor ingresa la Razón Social de la empresa'
          : 'Por favor ingresa el nombre del cliente o presiona "Consumidor Final"'
      )
      return
    }

    if (docType === 'FACTURA') {
      const cleanDoc = clientDoc.trim().replace(/\D/g, '')
      if (cleanDoc.length !== 11) {
        setEditClient(true)
        setError('Para emitir una Factura Electrónica es obligatorio ingresar un R.U.C. válido de 11 dígitos')
        return
      }
    }

    const validItems = items.filter((it) => it.product_id && Number(it.quantity) > 0)
    if (!validItems.length) {
      setError('Debes agregar al menos un artículo a la orden con cantidad mayor a cero')
      return
    }

    // Check inventory stock
    for (const it of validItems) {
      const prod = products.find((p) => p.id === it.product_id)
      if (prod && Number(it.quantity) > Number(prod.stock)) {
        setError(
          `Stock insuficiente para "${prod.name}". Stock actual en almacén: ${prod.stock} ${
            prod.unit || 'uds.'
          }`
        )
        return
      }
    }

    setIsProcessing(true)
    setProcessingStep(1)

    try {
      await new Promise((r) => setTimeout(r, 450))
      setProcessingStep(2)

      const saleItems = validItems.map(it => ({
        product_id: it.product_id,
        quantity: Number(it.quantity),
        unit_price: Number(it.unit_price)
      }))

      const methodTag =
        paymentStatus === 'pagado'
          ? `[Medio: ${paymentMethod.toUpperCase()}]`
          : '[A Crédito]'

      const sellerTag = sellerName
        ? `[Vendedor: ${sellerName}]`
        : user?.full_name
        ? `[Vendedor: ${user.full_name}]`
        : ''

      const finalNotes = [
        methodTag,
        purchaseOrder ? `OC: ${purchaseOrder}` : '',
        sellerTag,
        notes
      ]
        .filter(Boolean)
        .join(' - ')

      requireCompany(formAccount)
      const created = await salesService.create({
        client_id: selectedClientId || undefined,
        client_name: clientName.trim(),
        client_doc: clientDoc.trim() || undefined,
        client_phone: clientContactPhone.trim() || undefined,
        user_id: user?.id,
        status: paymentStatus,
        payment_method: paymentStatus === 'pagado' ? paymentMethod : 'credito',
        receipt_type: docType.toLowerCase(),
        items: saleItems,
        discount: discountVal,
        due_date: paymentStatus === 'pendiente' ? dueDate || null : null,
        notes: finalNotes || null,
        serie: serie || (docType === 'FACTURA' ? 'F001' : docType === 'BOLETA' ? 'B001' : 'NV01'),
        order_type: orderType || 'COMPRA VENTA',
        seller_name: sellerName || getDisplayUserName(user, 'Administrador'),
        idempotency_key: idempotencyKeyRef.current,
      })

      setProcessingStep(3)
      await new Promise((r) => setTimeout(r, 550))

      setIsProcessing(false)
      setCreatedSale({
        ...created,
        items: created?.items?.length ? created.items : saleItems,
        serie: serie || (docType === 'FACTURA' ? 'F001' : docType === 'BOLETA' ? 'B001' : 'NV01'),
        client:
          created?.client ||
          clients.find((c) => c.name === clientName.trim()) || {
            name: clientName.trim(),
            ruc: clientDoc.trim() || undefined,
            phone: clientContactPhone.trim() || undefined
          }
      })
    } catch (err) {
      setIsProcessing(false)
      const msg = err?.message || 'No se pudo registrar la venta'
      if (msg.toLowerCase().includes('idempotencia') && !msg.toLowerCase().includes('lista de ventas')) {
        setError(`${msg} Revisa la lista de ventas antes de volver a emitir.`)
      } else {
        setError(msg)
      }
    }
  }, [
    clientName, clientDoc, clientContactPhone, docType, items, products, paymentStatus,
    paymentMethod, sellerName, user, purchaseOrder, notes, serie, orderType, dueDate,
    discountVal, clients, selectedClientId, subtotal, cashReceived, total, productById
  ])

  useEffect(() => {
    if (busy) return
    const handleKeyDown = e => {
      if (e.repeat) return
      if (e.key === 'F2') {
        e.preventDefault()
        setShowCart(true)
        handleSubmit()
      } else if (e.key === 'F3') {
        e.preventDefault()
        focusCatalog()
      } else if (e.key === 'F4') {
        e.preventDefault()
        setScannerOpen(true)
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault()
        handleQuickClient()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [busy, handleSubmit, docType])

  const handleResetForm = () => {
    idempotencyKeyRef.current = generateIdempotencyKey()
    setCreatedSale(null)
    setClientName('')
    setClientDoc('')
    setClientContactPhone('')
    setSelectedClientId('')
    setItems([])
    setShowCart(false)
    setCatalogSearch('')
    setEditClient(false)
    setEditNotes(false)
    setDueDate('')
    productsService.list({ forceRefresh: true }).then(setProducts).catch(() => setError('No se pudo actualizar el stock.'))
    setPaymentStatus('pagado')
    setPaymentMethod('efectivo')
    setCashReceived('')
    setNotes('')
    setDiscount('')
    setPurchaseOrder('')
    setError('')
    setProcessingStep(0)
    setIsProcessing(false)
  }


  return (
    <AppLayout title="Punto de venta">
      <div className="pos-page">
        {shiftStatus.isClosed && !createdSale && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Lock size={20} />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-rose-900 dark:text-rose-200">
                  Turno de Caja Cerrado por Hoy
                </h2>
                <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                  Ya se realizó el cierre y arqueo de caja del día. Para continuar registrando ventas debes abrir un nuevo turno.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/ventas')}
                className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer hover:bg-rose-50 transition-colors"
              >
                Volver a Ventas
              </button>
              <button
                type="button"
                onClick={() => {
                  reopenShift(getTodayDateStr())
                  setError('')
                }}
                className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <Unlock size={14} />
                <span>Abrir Nuevo Turno</span>
              </button>
            </div>
          </div>
        )}

        <div className="pos-head">
          <button className="pos-outline" aria-label="Volver a ventas" onClick={() => requestLeave('/ventas')}><ArrowLeft size={18} /></button>
          <h1>Punto de venta</h1>
          <span className="pos-shift" data-closed={shiftStatus.isClosed}>{shiftStatus.isClosed ? 'Caja cerrada' : 'Caja abierta'}</span>
          <button className="pos-seller" title="Cambiar vendedor" onClick={() => setSellerPickerOpen(true)}>
            <User size={16} /><span>{sellerName || 'Vendedor'}</span><ChevronDown size={14} />
          </button>
          <div className="pos-switch pos-docs" role="group" aria-label="Tipo de comprobante">
            {documents.map(([type, label, code]) => (
              <button key={type} aria-pressed={docType === type} onClick={() => handleDocTypeChange(type)}>
                {label}<small>{code}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="pos-mobile pos-switch">
          <button aria-pressed={!showCart} onClick={() => setShowCart(false)}><LayoutGrid size={16} />Productos</button>
          <button aria-pressed={showCart} onClick={() => setShowCart(true)}><ShoppingCart size={16} />Carrito ({totalUnits})</button>
        </div>
        <div className="pos-workspace" data-cart={showCart}>
          <PosCatalog products={products} categories={categories} loading={loadingData} quantities={quantities}
            query={catalogSearch} setQuery={setCatalogSearch}
            searchRef={searchRef} onScan={() => setScannerOpen(true)} onAdd={addProductToCart} fmt={fmt} />

          <section className="pos-ticket" aria-label="Venta actual">
            <div className="pos-row pos-ticket-head">
              <h2><ShoppingCart size={18} />Venta actual <span className="pos-count" aria-live="polite">{totalUnits} {totalUnits === 1 ? 'ud.' : 'uds.'}</span></h2>
              <button className="pos-clear ml-auto" title="Notas y orden de compra" aria-expanded={editNotes}
                onClick={() => setEditNotes(!editNotes)}>
                <FileText size={14} />Notas{(notes || purchaseOrder) && <Check size={13} />}
              </button>
              <button className="pos-clear" disabled={!items.length} onClick={() => setConfirmClear(true)}><Trash2 size={14} />Vaciar</button>
            </div>
            <div className="pos-customer">
              <div className="pos-row">
                <button className="pos-find" onClick={openClients} title="Buscar cliente registrado">
                  <span><UserRound size={17} /></span>
                  <span><strong>{clientName || (docType === 'FACTURA' ? 'Seleccionar empresa' : 'Seleccionar cliente')}</strong>
                    <small>{[clientDoc, clientContactPhone].filter(Boolean).join(' · ') || 'Buscar en clientes'}</small>
                  </span>
                  <Search size={15} />
                </button>
                {docType !== 'FACTURA' && clientName !== 'CLIENTE GENERAL' && (
                  <button className="pos-link" title="Consumidor final (Alt+C)" onClick={handleQuickClient}>Consumidor final</button>
                )}
                <button aria-label="Editar cliente" className="pos-outline" aria-expanded={editClient} onClick={() => setEditClient(!editClient)}>
                  {editClient ? <Check size={15} /> : <Pencil size={14} />}
                </button>
              </div>
              {editClient && (
                <div className="pos-fields">
                  <label>{docType === 'FACTURA' ? 'Razón social' : 'Nombre del cliente'}
                    <input value={clientName} autoFocus onChange={e => { setClientName(e.target.value); setSelectedClientId('') }} />
                  </label>
                  <label>{docType === 'FACTURA' ? 'RUC' : 'DNI o RUC'}
                    <input value={clientDoc} inputMode="numeric" maxLength={11} onChange={e => { setClientDoc(e.target.value.replace(/\D/g, '')); setSelectedClientId('') }} />
                  </label>
                  <label>Teléfono<input value={clientContactPhone} type="tel" maxLength={15} onChange={e => setClientContactPhone(e.target.value)} /></label>
                </div>
              )}
            </div>
            <div className="pos-lines" ref={linesRef}>
              {!items.length && (
                <div className="pos-empty">
                  <span className="pos-bag"><ShoppingBag size={25} strokeWidth={1.6} /></span>
                  <strong>Tu carrito está vacío</strong>
                  <span>Selecciona un producto o escanea su código.</span>
                  <button className="pos-mobile pos-link" onClick={focusCatalog}>Ver catálogo</button>
                </div>
              )}
              {items.map((it, idx) => {
                const p = productById.get(it.product_id)
                const name = p?.name || 'Producto'
                const qty = Number(it.quantity)
                return (
                  <div className="pos-line" key={it.product_id}>
                    <span className="pos-thumb"><ProductImage product={p} /></span>
                    <strong title={name}>{name}</strong>
                    <button className="pos-remove" aria-label={'Quitar ' + name} onClick={() => removeItemRow(idx)}><X size={16} /></button>
                    <div className="pos-quantity">
                      <button disabled={qty <= 1} aria-label={'Restar ' + name} onClick={() => updateItem(idx, { quantity: qty - 1 })}><Minus size={13} /></button>
                      <input aria-label={'Cantidad de ' + name} type="number" min="1" inputMode="numeric" value={it.quantity}
                        onChange={e => updateItem(idx, { quantity: e.target.value })} />
                      <button disabled={qty >= Number(p?.stock)} aria-label={'Sumar ' + name} onClick={() => updateItem(idx, { quantity: qty + 1 })}><Plus size={13} /></button>
                    </div>
                    <label className="pos-money">S/
                      <input type="number" inputMode="decimal" min="0" step="0.01" aria-label={'Precio unitario de ' + name}
                        value={it.unit_price} onChange={e => updateItem(idx, { unit_price: e.target.value })} />
                    </label>
                    <b>{fmt(qty * Number(it.unit_price))}</b>
                  </div>
                )
              })}
            </div>
            {editNotes && (
              <div className="pos-notes pos-fields">
                <label>Notas<input placeholder="Observaciones de la venta" value={notes} onChange={e => setNotes(e.target.value)} /></label>
                <label>Orden de compra<input value={purchaseOrder} onChange={e => setPurchaseOrder(e.target.value)} /></label>
              </div>
            )}
            <PosPayment {...{ subtotal, discount, setDiscount, igvAmount, total, fmt, paymentStatus, setPaymentStatus, paymentMethod,
              setPaymentMethod, paymentConfig, setShowQrModal, cashReceived, setCashReceived, dueDate, setDueDate, error }}
              disabled={!items.length || isProcessing || shiftStatus.isClosed} onSubmit={handleSubmit} />
          </section>
          {!!items.length && (
            <button className="pos-mobile pos-pay pos-open-cart" onClick={() => { setShowCart(true); window.scrollTo(0, 0) }}>
              <ShoppingCart size={18} />Ver carrito ({totalUnits})<strong>{fmt(total)}</strong>
            </button>
          )}
        </div>
        <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title="¿Vaciar el carrito?" width="max-w-sm">
          <p>Se quitarán los productos, el descuento y el efectivo recibido. Se conservarán los datos del cliente.</p>
          <div className="pos-row mt-5">
            <button className="pos-outline" onClick={() => setConfirmClear(false)}>Cancelar</button>
            <button className="pos-outline text-rose-600" onClick={() => {
              setItems([]); setDiscount(''); setCashReceived(''); setError(''); setConfirmClear(false)
            }}>Vaciar carrito</button>
          </div>
        </Modal>


        {/* ═════════════════════════════════════════════════════════
            OVERLAY: EMISSION PROGRESS SCREEN
           ═════════════════════════════════════════════════════════ */}
        {isProcessing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-fade-in">
            <div className="module-surface bg-white dark:bg-[#18181b] rounded-2xl border border-slate-200 dark:border-zinc-700 p-6 max-w-sm w-full text-center shadow-2xl space-y-4 animate-slide-up">
              <div className="w-12 h-12 rounded-full border-3 border-teal-600 border-t-transparent animate-spin mx-auto flex items-center justify-center">
                <ShoppingCart size={18} className="text-teal-600 animate-pulse" />
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Emitiendo Comprobante Electrónico
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  {processingStep === 1 && 'Validando existencias en almacén…'}
                  {processingStep === 2 && 'Registrando comprobante y deduciendo inventario…'}
                  {processingStep === 3 && '¡Comprobante generado con éxito!'}
                </p>
              </div>

              <div className="w-full bg-slate-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-teal-700 h-full transition-all duration-300"
                  style={{
                    width:
                      processingStep === 1 ? '35%' : processingStep === 2 ? '75%' : '100%'
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            MODAL: COMPROBANTE EMITIDO CON ÉXITO
           ═════════════════════════════════════════════════════════ */}
        {createdSale && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
            <div className="module-surface relative w-full max-w-md bg-white dark:bg-[#141417] rounded-2xl shadow-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[92vh] animate-scale-in">
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-800/50">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check size={14} strokeWidth={3} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                      Comprobante Emitido con Éxito
                    </h3>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">
                      {createdSale.serie || serie || 'B001'}-{String(createdSale.id).slice(-6).toUpperCase()}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCreatedSale(null)
                    navigate('/ventas', { state: { created: true, clientName } })
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                  title="Cerrar"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Ticket Body (Scrollable) */}
              <div className="overflow-y-auto p-4 flex-1">
                <ReceiptModal
                  sale={createdSale}
                  client={createdSale.client || clients.find((c) => c.name === createdSale.client_name)}
                  products={products}
                  company={company}
                />
              </div>

              {/* Footer Actions */}
              <div className="p-3 bg-slate-50 dark:bg-zinc-800/60 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setCreatedSale(null)
                    navigate('/ventas', { state: { created: true, clientName } })
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Ir a Lista de Ventas
                </button>

                <button
                  type="button"
                  onClick={handleResetForm}
                  className="px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                >
                  <Plus size={13} strokeWidth={2.5} />
                  <span>Emitir Otra Venta</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* QR MODAL */}
        <PaymentQrModal
          isOpen={showQrModal}
          onClose={() => setShowQrModal(false)}
          method={paymentMethod}
          paymentConfig={paymentConfig}
          amount={total}
          currency="S/"
        />


        {/* MOBILE CLIENT PICKER */}
        {clientPickerOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-900/60 dark:bg-black/75 backdrop-blur-[2px] sm:items-center sm:justify-center p-0 sm:p-4 animate-fade-in">
            <div className="absolute inset-0" onClick={() => setClientPickerOpen(false)} />
            <div className="module-surface relative w-full sm:max-w-md bg-white dark:bg-[#181B2E] rounded-t-2xl sm:rounded-xl shadow-2xl border border-slate-200 dark:border-white/10 max-h-[82vh] flex flex-col overflow-hidden animate-slide-up">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Directorio de Clientes
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {clients.length} clientes registrados
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClientPickerOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-2.5 border-b border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={clientPickerSearch}
                    onChange={(e) => setClientPickerSearch(e.target.value)}
                    placeholder="Buscar por nombre, RUC, DNI o teléfono…"
                    autoFocus
                    className="w-full pl-8 pr-7 py-2 bg-white dark:bg-[#121420] border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                  {clientPickerSearch && (
                    <button
                      type="button"
                      onClick={() => setClientPickerSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 p-2.5 max-h-[50vh]">
                {docType !== 'FACTURA' && (
                <button
                  type="button"
                  onClick={() => {
                    handleQuickClient()
                    setClientPickerOpen(false)
                  }}
                  className="w-full text-left p-2.5 rounded-xl flex items-center justify-between gap-2.5 hover:bg-teal-50/70 dark:hover:bg-zinc-800 cursor-pointer mb-1 border border-dashed border-teal-200 dark:border-zinc-700 bg-teal-50/30 dark:bg-zinc-900/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center shrink-0">
                      <Zap size={14} className="text-amber-500 fill-amber-500" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Consumidor final
                      </p>
                      <p className="text-[10px] text-slate-400">Cliente general</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300">
                    RÁPIDO
                  </span>
                </button>)}

                {filteredPickerClients.length === 0 ? (
                  <div className="p-6 text-center text-slate-400">
                    <User size={22} className="mx-auto mb-1 opacity-40" />
                    <p className="text-xs font-bold">No se encontraron clientes</p>
                  </div>
                ) : (
                  filteredPickerClients.map((c) => {
                    const isSelected = selectedClientId === c.id
                    const initials = (c.name || 'C').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
                    const cleanPhone = (c.phone || '').replace(/^(?:tel[eé]?fono|telf?|cel)\s*[:#-]?\s*/i, '').trim()
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          handleClientSelect(c.id)
                          setClientPickerOpen(false)
                        }}
                        className={`w-full text-left p-2.5 rounded-xl flex items-center justify-between gap-2.5 transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-teal-50/80 dark:bg-teal-950/30 border-teal-700/40'
                            : 'border-transparent hover:bg-slate-50 dark:hover:bg-white/5 hover:border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-bold text-[11px] flex items-center justify-center shrink-0 border border-teal-100 dark:border-teal-900/40">
                            {initials}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {c.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-mono">
                              {c.ruc && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300">
                                  Doc: {c.ruc}
                                </span>
                              )}
                              {cleanPhone && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 truncate max-w-[200px]">
                                  Tel: {cleanPhone}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-teal-700 text-white flex items-center justify-center shrink-0">
                            <Check size={11} strokeWidth={3} />
                          </div>
                        )}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* MOBILE SELLER PICKER */}
        {sellerPickerOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-900/60 dark:bg-black/75 backdrop-blur-[2px] sm:items-center sm:justify-center p-0 sm:p-4 animate-fade-in">
            <div className="absolute inset-0" onClick={() => setSellerPickerOpen(false)} />
            <div className="module-surface relative w-full sm:max-w-md bg-white dark:bg-[#181B2E] rounded-t-2xl sm:rounded-xl shadow-2xl border border-slate-200 dark:border-white/10 max-h-[70vh] flex flex-col overflow-hidden animate-slide-up">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Vendedor Asignado
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Responsable de la emisión
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSellerPickerOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5 p-2">
                {sellerOptions.map((s, idx) => {
                  const isSelected = sellerName === s
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSellerName(s)
                        setSellerPickerOpen(false)
                      }}
                      className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-slate-100 dark:bg-zinc-800'
                          : 'hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {s}
                      </span>
                      {isSelected && (
                        <Check size={14} className="text-slate-900 dark:text-white shrink-0" strokeWidth={3} />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Modal de confirmación para descartar cambios si intenta salir */}
        {DiscardModalComponent}

        {/* Notificación flotante de escaneo rápido POS */}
        {scanToast && (
          <div role="status" className="fixed top-4 right-5 z-40 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold border border-slate-700 dark:border-slate-200 animate-slide-up">
            <ScanBarcode size={16} className="text-emerald-400 dark:text-emerald-600 shrink-0" />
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

        {/* Lector de Código de Barras con Cámara */}
        <BarcodeScannerModal
          isOpen={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScan={handleBarcodeScanned}
          title="Lector de Códigos de Barras POS"
          subtitle="Apunta la cámara al código de barras para agregarlo de inmediato a la venta"
        />

      </div>
    </AppLayout>
  )
}
