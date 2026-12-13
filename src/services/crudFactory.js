import { requestSignal } from '../lib/requestTimeout'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { localDb } from '../lib/localDb'
import { getAccountScope, requireCompany } from '../lib/companyContext'

// Cache ultra-rápido en memoria (0ms / sub-milisegundo)
const memoryCache = new Map() // key -> { data: Array, timestamp: number }
const inFlightRequests = new Map() // key -> Promise
const CACHE_TTL_MS = 60 * 1000
const PAGE_SIZE = 1000

// Al vencer el plazo se detiene la petición, pero la base ya pudo confirmar el cambio.
// Nunca reenviar una escritura ni mostrar un éxito sin la respuesta esperada.
export async function executeCompanyWrite(query, { stock = false } = {}) {
  const account = getAccountScope()
  requireCompany(account)
  const controller = new AbortController()
  query.abortSignal(controller.signal).retry(false)
  let timer
  try {
    const result = await Promise.race([
      query,
      new Promise(resolve => {
        timer = setTimeout(() => {
          resolve({ status: 0 })
          controller.abort()
        }, 25000)
      }),
    ])
    requireCompany(account)
    const confirmed = stock ? Number.isFinite(result.data) : Boolean(result.data?.id)
    if (result.status === 0 || result.status === 408 || result.status >= 500 || (!result.error && !confirmed)) {
      // La siguiente consulta del historial debe salir al servidor, sin usar datos anteriores.
      invalidateCache(null, { silent: true })
      throw new Error('El servidor no confirmó la operación. Actualiza la lista y comprueba si se guardó antes de repetirla.')
    }
    return result
  } finally {
    clearTimeout(timer)
  }
}

async function confirmedWrite(query, table) {
  const { data, error } = await executeCompanyWrite(query.single())
  if (error) {
    const failure = new Error(error.message || 'No se pudo guardar en ' + table)
    failure.code = error.code
    throw failure
  }
  return data
}

function getStorageKey(table, account) {
  return `cya_cache_${table}_${account.companyId}_${account.userId}`
}

export function invalidateCache(table, { silent = false } = {}) {
  if (!table) {
    memoryCache.clear()
    inFlightRequests.clear()
    try {
      if (typeof sessionStorage !== 'undefined') {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i)
          if (key && key.startsWith('cya_cache_')) {
            sessionStorage.removeItem(key)
          }
        }
      }
    } catch {}
    if (!silent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cya_cache_invalidated', { detail: { table: null } }))
    }
    return
  }
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(`${table}_`)) memoryCache.delete(k)
  }
  for (const k of Array.from(inFlightRequests.keys())) {
    if (k.startsWith(`${table}_`)) inFlightRequests.delete(k)
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i)
        if (key && key.startsWith(`cya_cache_${table}_`)) {
          sessionStorage.removeItem(key)
        }
      }
    }
  } catch {}

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cya_cache_invalidated', { detail: { table } }))
  }
}

export function invalidateRelated(table) {
  invalidateCache(table)
  if (table === 'sales') {
    invalidateCache('inventory_movements')
    invalidateCache('products')
  } else if (table === 'inventory_movements') {
    invalidateCache('products')
  } else if (table === 'purchases') {
    invalidateCache('inventory_movements')
    invalidateCache('products')
  }
}

export function createCrudService(table, { orderBy = 'created_at', ascending = false } = {}) {
  return {
    table,

    /**
     * Retorna de forma síncrona inmediata (0ms) los datos cacheados
     * ya sea de memoria RAM o de sessionStorage.
     */
    getCached(companyId = null) {
      const account = getAccountScope()
      if (isSupabaseConfigured && (!account.companyId || (companyId && companyId !== account.companyId))) return null
      const cacheKey = table + '_' + account.companyId + '_' + account.userId

      const mem = memoryCache.get(cacheKey)
      if (mem && Array.isArray(mem.data) && mem.data.length > 0) return mem.data

      try {
        if (typeof sessionStorage !== 'undefined') {
          const raw = sessionStorage.getItem(getStorageKey(table, account))
          if (raw) {
            const parsed = JSON.parse(raw)
            if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
              memoryCache.set(cacheKey, parsed)
              return parsed.data
            }
          }
        }
      } catch {}

      // Respaldo inmediato local (0ms) SOLO cuando Supabase no está configurado (modo demo)
      if (!isSupabaseConfigured) {
        try {
          const local = localDb.getTable(table)
          if (Array.isArray(local) && local.length > 0) {
            return local
          }
        } catch {}
      }

      return null
    },

    hasCache(companyId = null) {
      return this.getCached(companyId) !== null
    },

    invalidate() {
      invalidateCache(table)
    },

    async list(options = {}) {
      const forceRefresh = options?.forceRefresh === true

      if (!isSupabaseConfigured || !supabase) {
        const rows = localDb.getTable(table)
        return [...rows].sort((a, b) =>
          (ascending ? 1 : -1) * String(a[orderBy] ?? '').localeCompare(String(b[orderBy] ?? ''))
        )
      }

      const account = getAccountScope()
      const company_id = requireCompany(account)
      if (options?.companyId && options.companyId !== company_id) throw new Error('La empresa activa cambió.')
      const cacheKey = table + '_' + company_id + '_' + account.userId
      const storageKey = getStorageKey(table, account)
      const now = Date.now()

      // 1. Revisar caché en memoria o almacenamiento de sesión
      let cached = memoryCache.get(cacheKey)
      if (!cached) {
        try {
          if (typeof sessionStorage !== 'undefined') {
            const raw = sessionStorage.getItem(storageKey)
            if (raw) {
              const parsed = JSON.parse(raw)
              if (parsed && Array.isArray(parsed.data)) {
                memoryCache.set(cacheKey, parsed)
                cached = parsed
              }
            }
          }
        } catch {}
      }

      if (cached && !forceRefresh && now - cached.timestamp < CACHE_TTL_MS) return cached.data
      if (inFlightRequests.has(cacheKey)) return inFlightRequests.get(cacheKey)

      // No publicar una respuesta anterior a la última invalidación de esta tabla.
      const request = this._fetchRemote(account).then(data => {
        requireCompany(account)
        if (inFlightRequests.get(cacheKey) !== request) return data
        const payload = { data, timestamp: Date.now() }
        if (data.length) memoryCache.set(cacheKey, payload)
        else memoryCache.delete(cacheKey)
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem(storageKey)
            if (data.length) sessionStorage.setItem(storageKey, JSON.stringify(payload))
          }
        } catch {}
        return data
      }).finally(() => {
        if (inFlightRequests.get(cacheKey) === request) inFlightRequests.delete(cacheKey)
      })
      inFlightRequests.set(cacheKey, request)
      return request
    },

    async _fetchRemote(account) {
      // El límite de filas de la API puede ser menor que el tamaño de página.
      // El segundo criterio estabiliza el orden si hay nombres o fechas iguales.
      const rows = []
      let count = null
      do {
        let query = supabase.from(table)
          .select('*', rows.length ? {} : { count: 'exact' })
          .order(orderBy, { ascending }).order('id', { ascending: true })
        query = query.eq('company_id', requireCompany(account))
        const result = await query.range(rows.length, rows.length + PAGE_SIZE - 1)
          .abortSignal(requestSignal())
        if (result.error || !Array.isArray(result.data)) {
          throw new Error(result.error?.message || 'No se pudo cargar ' + table)
        }
        if (result.count != null) count = result.count
        if (!result.data.length) break
        rows.push(...result.data)
        if (count == null && result.data.length < PAGE_SIZE) break
      } while (count == null || rows.length < count)
      return rows
    },

    async get(id) {
      if (!isSupabaseConfigured || !supabase) {
        return localDb.getTable(table).find(row => row.id === id) || null
      }
      const account = getAccountScope()
      const companyId = requireCompany(account)
      let query = supabase.from(table).select('*').eq('id', id)
      if (companyId) query = query.eq('company_id', companyId)
      const { data, error } = await query.abortSignal(requestSignal()).maybeSingle()
      requireCompany(account)
      if (error) throw new Error(error.message)
      return data
    },

    async create(payload) {
      let created
      if (isSupabaseConfigured && supabase) {
        const companyId = requireCompany()
        created = await confirmedWrite(supabase.from(table).insert({ ...payload, company_id: companyId }).select(), table)
      } else {
        created = localDb.insert(table, payload)
      }
      invalidateRelated(table)
      return created
    },

    async update(id, patch) {
      let updated
      if (Object.hasOwn(patch, 'company_id')) throw new Error('No se puede cambiar la empresa de un registro.')
      if (isSupabaseConfigured && supabase) {
        updated = await confirmedWrite(supabase.from(table).update(patch).eq('id', id).eq('company_id', requireCompany()).select(), table)
      } else {
        updated = localDb.update(table, id, patch)
        if (!updated) throw new Error('No se encontró el registro para actualizar en ' + table)
      }
      invalidateRelated(table)
      return updated
    },

    async remove(id) {
      if (isSupabaseConfigured && supabase) {
        await confirmedWrite(supabase.from(table).delete().eq('id', id).eq('company_id', requireCompany()).select('id'), table)
      } else {
        localDb.remove(table, id)
      }
      invalidateRelated(table)
    },
  }
}
