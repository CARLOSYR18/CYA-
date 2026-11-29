/**
 * Gestión del estado de Turno / Caja diaria (Abierto vs Cerrado).
 * Persiste por fecha (YYYY-MM-DD) en localStorage y notifica a las vistas
 * mediante el evento global `cya_shift_changed`.
 */

const SHIFT_KEY_PREFIX = 'cya_cash_shift_closed_'

export function getTodayDateStr() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getShiftStatus(dateStr = getTodayDateStr()) {
  try {
    const raw = localStorage.getItem(`${SHIFT_KEY_PREFIX}${dateStr}`)
    if (!raw) return { isClosed: false, date: dateStr }
    const parsed = JSON.parse(raw)
    return {
      isClosed: Boolean(parsed?.isClosed),
      date: dateStr,
      closedAt: parsed?.closedAt || null,
      cashierName: parsed?.cashierName || '',
      closingId: parsed?.closingId || null,
    }
  } catch {
    return { isClosed: false, date: dateStr }
  }
}

export function closeShift(dateStr = getTodayDateStr(), closingRecord = null) {
  try {
    const payload = {
      isClosed: true,
      date: dateStr,
      closedAt: closingRecord?.closed_at || new Date().toISOString(),
      cashierName: closingRecord?.cashier_name || '',
      closingId: closingRecord?.id || null,
    }
    localStorage.setItem(`${SHIFT_KEY_PREFIX}${dateStr}`, JSON.stringify(payload))
    window.dispatchEvent(new CustomEvent('cya_shift_changed', { detail: payload }))
    return payload
  } catch {
    return { isClosed: true, date: dateStr }
  }
}

export function reopenShift(dateStr = getTodayDateStr()) {
  try {
    localStorage.removeItem(`${SHIFT_KEY_PREFIX}${dateStr}`)
    const payload = { isClosed: false, date: dateStr }
    window.dispatchEvent(new CustomEvent('cya_shift_changed', { detail: payload }))
    return payload
  } catch {
    return { isClosed: false, date: dateStr }
  }
}
