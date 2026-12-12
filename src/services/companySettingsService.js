import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { localDb } from '../lib/localDb'
import { getAccountScope, getSynchronousCompanyId, requireCompany, userKey } from '../lib/companyContext'
import { paymentMethodsService } from './paymentMethodsService'
import { requestSignal } from '../lib/requestTimeout'

const EXTRA_SETTINGS_KEY = 'cya_company_extra_settings'
const COMPANY_CACHE_KEY = 'cya_company_cache'
const loadingSettings = new WeakMap()

async function fetchSettings(owner) {
  const { data, error } = await supabase.from('companies').select('*').eq('id', owner.companyId)
    .abortSignal(requestSignal()).maybeSingle()
  if (owner !== getAccountScope() || error || data?.id !== owner.companyId) return null
  const full = { ...getCachedExtraSettings(), ...data }
  paymentMethodsService.hydrateFromCompany(full)
  saveStoredCompany(full)
  return full
}

function getCachedExtraSettings() {
  try {
    const raw = localStorage.getItem(userKey(EXTRA_SETTINGS_KEY))
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveCachedExtraSettings(patch) {
  try {
    const current = getCachedExtraSettings()
    localStorage.setItem(userKey(EXTRA_SETTINGS_KEY), JSON.stringify({ ...current, ...patch }))
  } catch {}
}

function getStoredCompany() {
  try {
    const raw = sessionStorage.getItem(userKey(COMPANY_CACHE_KEY))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveStoredCompany(data) {
  if (!data || data.id !== getSynchronousCompanyId()) return
  try {
    sessionStorage.setItem(userKey(COMPANY_CACHE_KEY), JSON.stringify(data))
  } catch {}
  // Un límite de almacenamiento del móvil no invalida la respuesta del servidor.
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cya_company_updated', { detail: data }))
    }
  } catch {}
}

export function clearStoredCompany() {
  try {
    paymentMethodsService.clearCached()
    if (getSynchronousCompanyId()) sessionStorage.removeItem(userKey(COMPANY_CACHE_KEY))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cya_company_updated', { detail: null }))
    }
  } catch {}
}

export const companySettingsService = {
  clearStoredCompany() {
    clearStoredCompany()
  },

  setCached(data) {
    if (!data) return
    saveStoredCompany(data)
  },

  getCached(expectedCompanyId = null) {
    const cached = getStoredCompany()
    if (!cached) {
      if (isSupabaseConfigured) return null
      try {
        const rows = localDb.getTable('company_settings')
        if (rows && rows[0]) return { ...getCachedExtraSettings(), ...rows[0] }
      } catch {}
      return null
    }
    if (cached.id !== getSynchronousCompanyId() || (expectedCompanyId && cached.id !== expectedCompanyId)) return null
    return { ...getCachedExtraSettings(), ...cached }
  },

  async get(options = {}) {
    const forceRefresh = options?.forceRefresh === true

    if (isSupabaseConfigured && supabase) {
      const owner = getAccountScope()
      if (!owner.companyId) return null
      // La barra, el asistente y el módulo pueden solicitar la ficha al mismo tiempo.
      if (loadingSettings.has(owner)) return loadingSettings.get(owner)
      const cached = this.getCached(owner.companyId)
      if (cached && !forceRefresh) return cached
      const pending = fetchSettings(owner).finally(() => loadingSettings.delete(owner))
      loadingSettings.set(owner, pending)
      return pending
    }

    const extra = getCachedExtraSettings()
    const rows = localDb.getTable('company_settings')
    const current = rows[0]
    if (!current) return null
    paymentMethodsService.hydrateFromCompany({ ...current, ...extra })
    const full = { ...extra, ...current }
    saveStoredCompany(full)
    return full
  },

  async save(data) {
    const owner = getAccountScope()
    const companyId = requireCompany(owner)
    if (data.id && data.id !== companyId) throw new Error('La configuración corresponde a otra empresa.')
    let result = null
    if (isSupabaseConfigured) {
      const cachedCurrent = getStoredCompany()
      const lockedName = cachedCurrent?.id === companyId && cachedCurrent?.name ? cachedCurrent.name : null
      let payload = { ...data }
      if (lockedName) {
        // El nombre comercial de la empresa no debe modificarse tras el registro
        delete payload.name
      }
      delete payload.id
      const { data: updated, error } = await supabase.from('companies').update(payload)
        .eq('id', companyId).select().single()
      requireCompany(owner)
      if (error || updated?.id !== companyId) throw new Error(error?.message || 'No se pudo guardar la empresa.')
      result = updated
    } else {
      const rows = localDb.getTable('company_settings')
      if (rows[0]) {
        result = localDb.update('company_settings', rows[0].id, data)
      } else {
        result = localDb.insert('company_settings', data)
      }
    }

    saveCachedExtraSettings({ currency: result.currency || 'S/', footer_message: result.footer_message || '' })
    paymentMethodsService.hydrateFromCompany(result)
    saveStoredCompany(result)
    return result
  },
}
