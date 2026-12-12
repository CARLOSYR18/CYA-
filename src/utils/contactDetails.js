// Los formularios existentes guardan los datos comerciales al inicio de notes.
// Separar solo las etiquetas generadas por el formulario y conservar el texto libre.
export function readContactNotes(value = '') {
  let notes = value || ''
  const fields = {}
  const prefix = /^\[(Tipo|Moneda|Segmento|Condición|Tarifa|Límite Crédito|Límite): ([^\]]+)\](?: \| | - |$)/
  let match
  while ((match = notes.match(prefix))) {
    if (Object.hasOwn(fields, match[1])) break
    fields[match[1]] = match[2]
    notes = notes.slice(match[0].length)
  }
  const limit = fields['Límite Crédito'] || fields['Límite'] || ''
  return { fields, notes, limit: limit.replace(/^S\/\s*/, '') }
}

// Solo las instalaciones antiguas necesitan reintentar sin la columna notes.
export async function saveContact(service, id, payload, confirmWithoutNotes) {
  const save = data => id ? service.update(id, data) : service.create(data)
  try {
    return await save(payload)
  } catch (error) {
    if (!['PGRST204', '42703'].includes(error.code) || !/\bnotes\b/i.test(error.message)) throw error
    const { notes, ...basic } = payload
    const defaults = service.table === 'suppliers'
      ? '[Tipo: DISTRIBUIDOR] - [Moneda: PEN]'
      : (payload.ruc?.startsWith('20') && payload.ruc.length === 11 ? '[Tipo: Persona Jurídica]' : '[Tipo: Persona Natural]')
    if (notes && notes !== defaults && !confirmWithoutNotes(
      'Esta base de datos aún no admite notas ni condiciones comerciales. ¿Guardar solo los datos básicos de identificación y contacto?'
    )) {
      throw new Error('No se guardaron cambios. Para conservar las notas, aplica la migración 20261212_01_contact_notes.sql.')
    }
    return save(basic)
  }
}
