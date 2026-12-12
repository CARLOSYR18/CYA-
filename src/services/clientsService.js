import { getAccountScope, requireCompany } from '../lib/companyContext'
import { createCrudService } from './crudFactory'

const base = createCrudService('clients', { orderBy: 'name', ascending: true })

export const clientsService = {
  ...base,

  async create(payload) {
    const cleanPayload = {
      name: payload.name?.trim(),
      ruc: payload.ruc || payload.document_number || null,
      phone: payload.phone || null,
      email: payload.email || null,
      address: payload.address || null,
      contact_name: payload.contact_name || null,
    }

    if (payload.notes !== undefined) cleanPayload.notes = payload.notes
    return base.create(cleanPayload)
  },

  async update(id, payload) {
    const cleanPayload = {}
    if (payload.name !== undefined) cleanPayload.name = payload.name?.trim()
    if (payload.ruc !== undefined || payload.document_number !== undefined) {
      cleanPayload.ruc = payload.ruc || payload.document_number || null
    }
    if (payload.phone !== undefined) cleanPayload.phone = payload.phone || null
    if (payload.email !== undefined) cleanPayload.email = payload.email || null
    if (payload.address !== undefined) cleanPayload.address = payload.address || null
    if (payload.contact_name !== undefined) cleanPayload.contact_name = payload.contact_name || null

    if (payload.notes !== undefined) cleanPayload.notes = payload.notes
    return base.update(id, cleanPayload)
  },

  // Busca un cliente por nombre (y teléfono si se da); si no existe, lo crea.
  // Así en "Nueva venta" solo se escribe el nombre, sin un formulario aparte.
  async findOrCreateByName(name, phone, ruc = null) {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('El nombre del cliente es obligatorio')
    const owner = getAccountScope()
    const all = await base.list()
    requireCompany(owner)
    const match = all.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        (!phone || !c.phone || c.phone === phone) &&
        (!ruc || !c.ruc || c.ruc === ruc)
    )
    if (match) {
      const patch = {}
      if (phone && !match.phone) patch.phone = phone
      if (ruc && !match.ruc) patch.ruc = ruc
      if (Object.keys(patch).length > 0) return base.update(match.id, patch)
      return match
    }
    return base.create({ name: trimmed, phone: phone || null, ruc: ruc || null })
  },
}
