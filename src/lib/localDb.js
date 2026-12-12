// Mock "database" backed by localStorage. Table shapes mirror supabase/schema.sql
// exactly, so switching a service from localDb to supabase later is a
// mechanical swap, not a rewrite. See src/services/*.js.

import { getAccountScope } from './companyContext'
import { seedData } from '../data/seed'

const STORAGE_KEY = 'inventory_erp_db_v1'

function loadAll() {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seedData))
    return structuredClone(seedData)
  }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
    return parsed
  } catch {
    throw new Error('No se pudo leer la base local. Se conservó el contenido original.')
  }
}

function saveAll(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `id_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

// Los datos iniciales sin company_id pertenecen solo a la empresa de demostración.
function belongsToAccount(table, row) {
  const { companyId, userId } = getAccountScope()
  if (!userId && table === 'profiles') return true
  if (userId && !companyId) return table === 'profiles' && row.id === userId
  const demoId = seedData.company_settings[0].id
  const owner = table === 'company_settings' ? row.id : row.company_id || demoId
  return owner === (companyId || demoId)
}

export const localDb = {
  find(table, id) {
    return this.getTable(table).find(row => row.id === id)
  },
  getTable(table) {
    const db = loadAll()
    return (db[table] || []).filter(row => belongsToAccount(table, row))
  },
  insert(table, row) {
    const db = loadAll()
    const record = { id: uid(), created_at: new Date().toISOString(), ...row }
    const { companyId } = getAccountScope()
    if (companyId && table !== 'company_settings') record.company_id = companyId
    if (!belongsToAccount(table, record)) throw new Error('Empresa local incorrecta.')
    db[table] = [...(db[table] || []), record]
    saveAll(db)
    return record
  },
  update(table, id, patch) {
    const db = loadAll()
    const row = db[table]?.find(r => r.id === id && belongsToAccount(table, r))
    if (!row) throw new Error('Registro local no disponible.')
    const updated = { ...row, ...patch, id }
    if (!belongsToAccount(table, updated)) throw new Error('Empresa local incorrecta.')
    Object.assign(row, updated)
    saveAll(db)
    return row
  },
  remove(table, id) {
    const db = loadAll()
    db[table] = (db[table] || []).filter((r) => r.id !== id || !belongsToAccount(table, r))
    saveAll(db)
  },
  reset() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seedData))
  },
}
