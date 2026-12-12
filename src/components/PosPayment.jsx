import { AlertCircle, ArrowRight, Banknote, CreditCard, Landmark, QrCode } from 'lucide-react'

const methods = [
  ['efectivo', 'Efectivo', <Banknote size={17} />],
  ['yape', 'Yape', <img src="/yape-logo.png" alt="" />],
  ['plin', 'Plin', <img src="/plin-logo.png" alt="" />],
  ['transferencia', 'Transf.', <Landmark size={16} />],
  ['tarjeta', 'POS', <CreditCard size={17} />],
]

export default function PosPayment({
  subtotal, discount, setDiscount, igvAmount, total, fmt, paymentStatus, setPaymentStatus, paymentMethod,
  setPaymentMethod, paymentConfig, setShowQrModal, cashReceived, setCashReceived, dueDate, setDueDate,
  disabled, error, onSubmit,
}) {
  const credit = paymentStatus === 'pendiente'
  const cash = !credit && paymentMethod === 'efectivo'
  const change = Math.round(Number(cashReceived) * 100) - Math.round(total * 100)
  const short = cashReceived !== '' && change < 0

  return (
    <div className="pos-payment">
      <div className="pos-totals">
        <div className="pos-row"><span>Subtotal</span><b>{fmt(subtotal)}</b></div>
        <label className="pos-row">Descuento
          <span className="pos-money">S/
            <input type="number" min="0" max={subtotal} step="0.01" inputMode="decimal" aria-label="Descuento en soles"
              placeholder="0.00" value={discount} onChange={e => setDiscount(e.target.value)} />
          </span>
        </label>
        <div className="pos-row"><span>IGV incluido (18 %)</span><b>{fmt(igvAmount)}</b></div>
        <div className="pos-row pos-grand"><strong>Total</strong><strong>{fmt(total)}</strong></div>
      </div>
      <div className="pos-row">
        <h3>Forma de pago</h3>
        <div className="pos-switch">
          <button aria-pressed={!credit} onClick={() => setPaymentStatus('pagado')}>Contado</button>
          <button aria-pressed={credit} onClick={() => setPaymentStatus('pendiente')}>Crédito</button>
        </div>
      </div>
      {credit ? (
        <label className="pos-row">Fecha de vencimiento
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
        </label>
      ) : (
        <>
          <div className="pos-methods">
            {methods.map(([id, label, icon]) => (
              <button key={id} aria-pressed={paymentMethod === id} onClick={() => setPaymentMethod(id)}
                title={id === 'transferencia' ? 'Transferencia bancaria' : label}>{icon}{label}</button>
            ))}
          </div>
          {cash && (
            <>
              <div className="pos-cash">
                <label className="pos-money">S/
                  <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Efectivo recibido"
                    placeholder="Recibido" value={cashReceived} onChange={e => setCashReceived(e.target.value)} />
                  <button type="button" className="pos-link" onClick={() => setCashReceived(total.toFixed(2))}>Exacto</button>
                </label>
                <span aria-live="polite" data-short={short}>{short ? 'Falta' : 'Vuelto'} <b>{fmt(cashReceived ? Math.abs(change) / 100 : 0)}</b></span>
              </div>
              <div className="pos-bills">
                {[20, 50, 100, 200].map(n => <button key={n} onClick={() => setCashReceived(String(n))}>S/ {n}</button>)}
              </div>
            </>
          )}
          {['yape', 'plin'].includes(paymentMethod) && paymentConfig?.[paymentMethod]?.qr_image && (
            <button className="pos-outline" onClick={() => setShowQrModal(true)}><QrCode size={16} />Mostrar QR de {paymentMethod === 'yape' ? 'Yape' : 'Plin'}</button>
          )}
        </>
      )}
      {error && <p className="pos-error" role="alert"><AlertCircle size={16} />{error}</p>}
      <button className="pos-pay" onClick={onSubmit} disabled={disabled} aria-keyshortcuts="F2">
        {credit ? 'Registrar venta a crédito' : 'Cobrar'}<kbd>F2</kbd><ArrowRight size={18} />
      </button>
    </div>
  )
}
