import { companyKey } from './companyContext'
import { localDay } from '../utils/dashboard'
/**
 * Gestión del estado de Turno / Caja diaria (Abierto vs Cerrado).
 * Persiste por fecha (YYYY-MM-DD) en localStorage y notifica a las vistas
 * mediante el evento global `cya_shift_changed`.
 */

const SHIFT_KEY_PREFIX = 'cya_cash_shift_closed_'

export function getTodayDateStr() {
  return localDay(new Date())
}

export function getShiftStatus(dateStr = getTodayDateStr()) {
  try {
    const raw = localStorage.getItem(companyKey(SHIFT_KEY_PREFIX + dateStr))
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
    localStorage.setItem(companyKey(SHIFT_KEY_PREFIX + dateStr), JSON.stringify(payload))
    window.dispatchEvent(new CustomEvent('cya_shift_changed', { detail: payload }))
    return payload
  } catch {
    return { isClosed: true, date: dateStr }
  }
}

export function reopenShift(dateStr = getTodayDateStr()) {
  try {
    localStorage.removeItem(companyKey(SHIFT_KEY_PREFIX + dateStr))
    const payload = { isClosed: false, date: dateStr }
    window.dispatchEvent(new CustomEvent('cya_shift_changed', { detail: payload }))
    return payload
  } catch {
    return { isClosed: false, date: dateStr }
  }
}
