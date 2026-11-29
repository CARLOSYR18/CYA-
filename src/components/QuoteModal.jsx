import { forwardRef, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer, MessageCircle, Copy, Check, ArrowRightCircle, Loader2, FileText } from 'lucide-react'
import Modal from './ui/Modal'
import { shareReceiptAsImage } from '../lib/shareReceipt'
import { numberToWordsPE } from '../utils/numberToWords'

const money = (n) =>
  `S/ ${(Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const ProformaBody = forwardRef(function ProformaBody({ quote, products = [], company = null }, ref) {
  const [logoError, setLogoError] = useState(false)
  const companyName = company?.name || 'MI EMPRESA'
  const companyRuc = company?.ruc || ''
  const companyAddress = company?.address || ''
  const companyPhone = company?.phone || ''

  const items = Array.isArray(quote?.items) ? quote.items : []
  const productName = (it) => {
    const found = products.find((p) => String(p.id) === String(it.product_id))
    return found?.name || it.product_name || 'Producto'
  }

  const subtotal = items.reduce((s, it) => s + (Number(it.quantity) || 1) * (Number(it.unit_price ?? it.price) || 0), 0)
  const discount = Number(quote?.discount || 0)
  const total = Math.max(subtotal - discount, 0)
  const opGravada = Number((total / 1.18).toFixed(2))
  const igv = Number((total - opGravada).toFixed(2))

  const quoteCode = quote?.quote_number || `COT-${String(quote?.id || '').slice(-6).toUpperCase()}`
  const createdDate = quote?.created_at
    ? new Date(quote.created_at).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : new Date().toLocaleDateString('es-PE')
  const validUntil = quote?.valid_until
    ? new Date(quote.valid_until + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '7 días'

  return (
    <div
      ref={ref}
      className="bg-white text-slate-900 px-5 sm:px-6 pt-5 pb-6 rounded-md shadow-xl border border-slate-300 w-full max-w-[380px] mx-auto text-[11px] leading-tight"
      style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", backgroundColor: '#ffffff' }}
    >
      {/* Header Empresa */}
      <div className="text-center pb-2.5">
        {company?.logo_url && !logoError ? (
          <div className="h-11 max-w-[160px] mx-auto mb-1.5 flex items-center justify-center">
            <img
              src={company.logo_url}
              alt={companyName}
              className="max-h-11 max-w-full w-auto h-auto object-contain"
              crossOrigin="anonymous"
              onError={() => setLogoError(true)}
            />
          </div>
        ) : (
          <div className="w-9 h-9 rounded-lg bg-[#1A5BE8] text-white flex items-center justify-center font-black text-xs mx-auto mb-1.5">
            {companyName.slice(0, 2).toUpperCase()}
          </div>
        )}
        <h2 className="font-black text-[13.5px] text-slate-900 uppercase tracking-tight">{companyName}</h2>
        {companyAddress && <p className="text-[10px] text-slate-500 mt-0.5">{companyAddress}</p>}
        {companyPhone && <p className="text-[10px] font-mono text-slate-600 mt-0.5">Telf: {companyPhone}</p>}
      </div>

      {/* Recuadro Proforma */}
      <div className="my-2 py-2 px-2.5 border border-slate-800 rounded text-center bg-slate-50">
        {companyRuc && <p className="font-mono text-[10.5px] font-bold text-slate-900 tracking-wider">R.U.C. N° {companyRuc}</p>}
        <p className="font-black text-[11px] uppercase text-slate-900 tracking-wide mt-0.5">PROFORMA / COTIZACIÓN</p>
        <p className="font-mono font-black text-[12px] text-[#1A5BE8] tracking-widest mt-0.5">{quoteCode}</p>
      </div>

      {/* Datos Cliente y Vigencia */}
      <div className="border-t border-b border-dashed border-slate-300 py-2 my-2 space-y-1 text-[10.5px]">
        <div className="flex justify-between">
          <span className="text-slate-500 font-semibold text-[10px]">FECHA EMISIÓN:</span>
          <span className="font-mono font-bold text-slate-900">{createdDate}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500 font-semibold text-[10px]">VÁLIDA HASTA:</span>
          <span className="font-mono font-bold text-amber-700">{validUntil}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500 font-semibold text-[10px] shrink-0">CLIENTE:</span>
          <span className="font-bold text-slate-900 text-right uppercase truncate">{quote?.client_name || 'Cliente Particular'}</span>
        </div>
        {quote?.client_document && (
          <div className="flex justify-between">
            <span className="text-slate-500 font-semibold text-[10px]">DNI / RUC:</span>
            <span className="font-mono font-bold text-slate-800">{quote.client_document}</span>
          </div>
        )}
        {quote?.client_phone && (
          <div className="flex justify-between">
            <span className="text-slate-500 font-semibold text-[10px]">TELÉFONO:</span>
            <span className="font-mono font-semibold text-slate-800">{quote.client_phone}</span>
          </div>
        )}
      </div>

      {/* Tabla de Productos */}
      <div className="py-1.5 border-b border-dashed border-slate-300">
        <div className="flex justify-between text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500 pb-1 border-b border-slate-200">
          <span>[Cant] Descripción</span>
          <span>Importe</span>
        </div>
        <div className="divide-y divide-slate-100">
          {items.map((it, idx) => {
            const qty = Number(it.quantity) || 1
            const price = Number(it.unit_price ?? it.price) || 0
            return (
              <div key={idx} className="py-1.5 flex justify-between gap-2 items-start">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 uppercase leading-snug">
                    {qty} x {productName(it)}
                  </p>
                  <p className="text-[9.5px] font-mono text-slate-500">P.Unit: {money(price)}</p>
                </div>
                <span className="font-mono font-bold text-slate-900 shrink-0">{money(qty * price)}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Totales */}
      <div className="py-2 space-y-1 text-[10.5px] border-b border-dashed border-slate-300">
        {discount > 0 && (
          <>
            <div className="flex justify-between text-slate-600">
              <span>SUBTOTAL:</span>
              <span className="font-mono">{money(subtotal)}</span>
            </div>
            <div className="flex justify-between text-rose-600 font-semibold">
              <span>DESCUENTO:</span>
              <span className="font-mono">-{money(discount)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between text-slate-500">
          <span>OP. GRAVADA:</span>
          <span className="font-mono">{money(opGravada)}</span>
        </div>
        <div className="flex justify-between text-slate-500">
          <span>I.G.V. (18%):</span>
          <span className="font-mono">{money(igv)}</span>
        </div>
        <div className="flex justify-between items-center pt-1.5 border-t border-slate-300 text-[12.5px]">
          <span className="font-black text-slate-900">TOTAL COTIZADO:</span>
          <span className="font-mono font-black text-slate-900">{money(total)}</span>
        </div>
        <p className="text-[9px] font-mono text-slate-500 uppercase pt-0.5">
          SON: {numberToWordsPE(total)}
        </p>
      </div>

      {/* Condiciones / Notas */}
      {quote?.notes && (
        <div className="py-2 border-b border-dashed border-slate-300 text-[10px]">
          <p className="font-extrabold uppercase text-[9px] text-slate-500">Condiciones / Observaciones:</p>
          <p className="text-slate-700 mt-0.5 leading-snug">{quote.notes}</p>
        </div>
      )}

      <div className="pt-3 text-center text-[9.5px] text-slate-400 space-y-1">
        <p className="font-semibold text-slate-600">Documento informativo — No válido como comprobante SUNAT</p>
        <p>Precios sujetos a disponibilidad de stock hasta la fecha de vigencia.</p>
      </div>
    </div>
  )
})

export default function QuoteModal({ open, onClose, quote, products = [], company = null, onConvert }) {
  const [copied, setCopied] = useState(false)
  const [sharing, setSharing] = useState(false)
  const visibleRef = useRef(null)

  if (!open || !quote) return null

  const items = Array.isArray(quote.items) ? quote.items : []
  const productName = (it) => {
    const found = products.find((p) => String(p.id) === String(it.product_id))
    return found?.name || it.product_name || 'Producto'
  }
  const total = Number(quote.total || 0)
  const quoteCode = quote.quote_number || `COT-${String(quote.id || '').slice(-6).toUpperCase()}`
  const companyName = company?.name || 'MI EMPRESA'

  const shareText = `*${companyName}* — PROFORMA 📄
*N° Cotización:* ${quoteCode}
*Cliente:* ${quote.client_name || 'Cliente Particular'}
*Vigencia:* ${quote.valid_until || '7 días'}
-----------------------------
${items.map((it) => `• ${it.quantity}x ${productName(it)} = ${money((it.quantity || 1) * (it.unit_price ?? it.price ?? 0))}`).join('\n')}
-----------------------------
*TOTAL COTIZADO: ${money(total)}*
${quote.notes ? `Notas: ${quote.notes}\n` : ''}¡Quedamos atentos a su confirmación!`

  const handleCopy = () => {
    navigator.clipboard.writeText(shareText)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleWhatsApp = async () => {
    if (!visibleRef.current || sharing) return
    setSharing(true)
    try {
      await shareReceiptAsImage(visibleRef.current, {
        fileName: `cotizacion-${quoteCode}.png`,
        whatsappText: `Hola ${quote.client_name || ''}, te enviamos la cotización ${quoteCode} de ${companyName} por un total de ${money(total)}.`,
        phone: quote.client_phone || undefined,
      })
    } catch (err) {
      console.error('Error compartiendo cotización:', err)
    } finally {
      setSharing(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Proforma ${quoteCode}`} width="max-w-lg">
      <div className="space-y-3">
        <div className="overflow-y-auto max-h-[68vh] p-3 sm:p-4 flex justify-center items-start bg-slate-200/80 dark:bg-zinc-950 rounded-2xl shadow-inner">
          <ProformaBody ref={visibleRef} quote={quote} products={products} company={company} />
        </div>

        {/* Portal de impresión 1 sola página */}
        {typeof document !== 'undefined' && createPortal(
          <div id="receipt-print-area" className="bg-white">
            <ProformaBody quote={quote} products={products} company={company} />
          </div>,
          document.body
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 active:scale-95 text-white font-bold text-xs py-2.5 px-3 rounded-xl transition-all cursor-pointer"
          >
            <Printer size={15} />
            <span>Imprimir / PDF</span>
          </button>

          <button
            type="button"
            disabled={sharing}
            onClick={handleWhatsApp}
            className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-70 active:scale-95 text-white font-bold text-xs py-2.5 px-3 rounded-xl transition-all cursor-pointer"
          >
            {sharing ? <Loader2 size={15} className="animate-spin" /> : <MessageCircle size={15} />}
            <span>{sharing ? 'Generando…' : 'Enviar WhatsApp'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 active:scale-95 text-slate-700 dark:text-zinc-200 font-bold text-xs py-2.5 px-3 rounded-xl transition-all cursor-pointer"
          >
            {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
            <span>{copied ? '¡Copiado!' : 'Copiar Texto'}</span>
          </button>
        </div>

        {onConvert && quote.status !== 'convertida' && (
          <button
            type="button"
            onClick={() => {
              onClose()
              onConvert(quote)
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#1A5BE8] to-[#1342B2] hover:from-[#1650D1] hover:to-[#0F3696] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all"
          >
            <ArrowRightCircle size={15} />
            <span>Convertir esta Cotización en Venta</span>
          </button>
        )}
      </div>
    </Modal>
  )
}
