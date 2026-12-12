import { erpTables } from './src/lib/erpTables.js'

// Las lecturas usan el mismo proyecto que el cliente de este despliegue.
// Vercel conserva los permisos de la solicitud y no añade claves del servidor.
const origin = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
const checks = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(origin || '')
  ? erpTables.map(table => ({
      source: '/erp-verificacion/' + table,
      destination: origin + '/rest/v1/' + table,
    }))
  : []

export const config = {
  headers: ['/', '/login', '/acceso', '/index.html', '/erp-verificacion/(.*)'].map(source => ({
    source,
    headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
  })),
  rewrites: [
    ...checks,
    { source: '/(.*)', destination: '/index.html' },
  ],
}
