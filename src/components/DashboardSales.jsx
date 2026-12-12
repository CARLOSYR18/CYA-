import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { ArrowUpRight, ChevronLeft, ChevronRight, Search, ReceiptText, X } from 'lucide-react'
import Modal from './ui/Modal'
import Receipt from './Receipt'
import PaymentQrModal from './PaymentQrModal'
import { salesService } from '../services/salesService'
import { paymentMethodsService } from '../services/paymentMethodsService'
import { dateLabel, number } from '../utils/dashboard'

const PAGE_SIZE = 6
const statuses = { pagado: 'Pagada', pendiente: 'Pendiente', anulado: 'Anulada' }

function Status({ value }) {
  return <span className={`db-status db-${value}`}>{statuses[value] || value || 'Sin estado'}</span>
}

function SaleDetail({ invoice, products, company, currency, formatMoney, onClose, onPaid }) {
  const [receipt, setReceipt] = useState(false)
  const [method, setMethod] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const config = paymentMethodsService.get()
  const pending = invoice.status === 'pendiente'

  const pay = async () => {
    if (!pending || saving) return
    setSaving(true)
    setError(false)
    try {
      await salesService.update(invoice.id, { status: 'pagado' })
      onPaid(invoice.id)
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  if (method) {
    return <PaymentQrModal isOpen onClose={() => setMethod(null)} method={method}
      paymentConfig={config} currency={currency} amount={invoice.total} />
  }
  if (receipt) {
    return (
      <Modal open title="Comprobante de venta" onClose={() => setReceipt(false)}>
        <Receipt sale={invoice.raw} client={invoice.client || { name: invoice.customer, phone: invoice.client_phone }}
          products={products} company={company} />
      </Modal>
    )
  }

  return (
    <Modal open width="max-w-2xl" title={`Venta · ${invoice.code}`} onClose={onClose}>
      <div className="db db-detail">
        <div className="db-between">
          <div>
            <h2>{invoice.customer}</h2>
            <small>{company?.name} · {dateLabel(invoice.day)}</small>
            {pending && invoice.due_date && <small>Vencimiento · {dateLabel(invoice.due_date)}</small>}
          </div>
          <Status value={invoice.status} />
        </div>
        {invoice.items.map((item, index) => (
          <div key={index} className="db-between db-entry">
            <div>{item.name}<small>{number(item.qty)} × {formatMoney(item.price)}</small></div>
            <b>{formatMoney(item.qty * item.price)}</b>
          </div>
        ))}
        {!invoice.items.length && <p>Sin detalle de productos registrado.</p>}
        <div className="db-summary">
          <div className="db-between">Subtotal <b>{formatMoney(invoice.subtotal ?? salesService.subtotal(invoice.raw))}</b></div>
          {Number(invoice.discount) > 0 && <div className="db-between">Descuento <b>− {formatMoney(invoice.discount)}</b></div>}
          <div className="db-between">Total <strong>{formatMoney(invoice.total)}</strong></div>
          <div className="db-between">Saldo pendiente <b>{formatMoney(pending ? invoice.total : 0)}</b></div>
        </div>
        {pending && (
          <div className="db-flex flex-wrap">
            {Object.entries({ yape: 'Yape', plin: 'Plin', transfer: 'Transferencia' }).map(([key, name]) =>
              config?.[key]?.enabled !== false && (
                <button className="db-btn" key={key} onClick={() => setMethod(key)}>{name}</button>
              )
            )}
          </div>
        )}
        {error && <p role="alert">No se pudo registrar el pago. Revisa la venta e inténtalo otra vez.</p>}
        <div className="db-between">
          <button className="db-btn" onClick={() => setReceipt(true)}><ReceiptText size={16} />Ver boleta</button>
          {pending && <button disabled={saving} className="db-btn db-primary" onClick={pay}>{saving ? 'Guardando…' : 'Marcar como pagada'}</button>}
        </div>
      </div>
    </Modal>
  )
}

export default function DashboardSales({ invoices, products, company, formatMoney, currency, filters, setFilters, onPaid }) {
  const [selectedId, setSelectedId] = useState(null)
  const selected = selectedId == null ? null : invoices.find(row => row.id === selectedId)
  const { search = '', customer = '', status = '', month = '', page = 1 } = filters
  const update = change => setFilters({ ...filters, page: 1, ...change })
  const customers = useMemo(() => [...new Set(invoices.map(row => row.customer))].sort((a, b) => a.localeCompare(b, 'es')), [invoices])
  const months = [...new Set(invoices.map(row => row.day.slice(0, 7)).filter(Boolean))]
  if (month && !months.includes(month)) months.unshift(month)

  const filtered = useMemo(() => {
    const query = search.toLowerCase().trim()
    return invoices.filter(row => {
      if (status && (status === 'activas' ? row.status === 'anulado' : row.status !== status)) return false
      if (customer && row.customer !== customer) return false
      if (month && !row.day.startsWith(month)) return false
      if (!query) return true
      return [row.code, row.customer, row.total, ...row.items.map(item => item.name)]
        .some(value => String(value).toLowerCase().includes(query))
    })
  }, [invoices, search, status, customer, month])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const start = (current - 1) * PAGE_SIZE
  const rows = filtered.slice(start, start + PAGE_SIZE)

  return (
    <section className="db-card db-sales">
      <div className="db-between">
        <h2>Registro de ventas <span className="db-count">{number(filtered.length)}</span></h2>
        <Link className="db-link" to="/ventas">Ver ventas <ArrowUpRight size={14} /></Link>
      </div>
      <div className="db-filters">
        <label className="db-input">
          <Search size={16} />
          <input type="search" aria-label="Buscar ventas" placeholder="Cliente, comprobante o producto"
            value={search} onChange={e => update({ search: e.target.value })} />
        </label>
        <select className="db-input" aria-label="Cliente" value={customer} onChange={e => update({ customer: e.target.value })}>
          <option value="">Todos los clientes</option>
          {customers.map(name => <option key={name}>{name}</option>)}
        </select>
        <select className="db-input" aria-label="Estado" value={status} onChange={e => update({ status: e.target.value })}>
          <option value="">Todos los estados</option>
          <option value="activas">Sin anuladas</option>
          <option value="pendiente">Pendientes</option>
          <option value="pagado">Pagadas</option>
          <option value="anulado">Anuladas</option>
        </select>
        <select className="db-input" aria-label="Mes de venta" value={month} onChange={e => update({ month: e.target.value })}>
          <option value="">Todos los meses</option>
          {months.map(key => <option key={key} value={key}>{dateLabel(key + '-01', { month: 'long', year: 'numeric' })}</option>)}
        </select>
        {(customer || search || status || month) && (
          <button className="db-link" onClick={() => setFilters({})}><X size={15} />Limpiar</button>
        )}
      </div>
      {rows.length ? (
        <>
          <table aria-label="Ventas y comprobantes">
            <thead><tr>
              <th>Comprobante</th><th>Cliente</th><th>Fecha</th><th>Estado</th>
              <th className="text-right">Importe</th><th aria-label="Detalle" />
            </tr></thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} onClick={() => setSelectedId(row.id)}>
                  <td><button className="db-link" aria-label={`Ver venta ${row.code}`}>{row.code}</button></td>
                  <td>{row.customer}</td>
                  <td>{dateLabel(row.day)}</td>
                  <td><Status value={row.status} /></td>
                  <td className="text-right font-semibold">{formatMoney(row.total)}</td>
                  <td><ChevronRight size={15} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="db-between db-pager">
            <span aria-live="polite">{start + 1}–{start + rows.length} de {number(filtered.length)} ventas</span>
            <div className="db-flex">
              <button className="db-icon" disabled={current <= 1} aria-label="Anterior" onClick={() => update({ page: current - 1 })}><ChevronLeft size={16} /></button>
              {current} / {pages}
              <button className="db-icon" disabled={current >= pages} aria-label="Siguiente" onClick={() => update({ page: current + 1 })}><ChevronRight size={16} /></button>
            </div>
          </div>
        </>
      ) : (
        <div className="db-empty">
          {invoices.length ? 'No hay ventas con estos filtros.' : 'Aún no hay ventas registradas.'}
          {!invoices.length && <Link className="db-link" to="/ventas/nueva">Registrar una venta</Link>}
        </div>
      )}
      {selected && createPortal(
        <SaleDetail invoice={selected} onClose={() => setSelectedId(null)}
          {...{ products, company, currency, formatMoney, onPaid }} />,
        document.body
      )}
    </section>
  )
}
