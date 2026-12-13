import { erpTables, erpProcedures } from './src/lib/erpTables.js'

// Las operaciones usan el mismo proyecto que el cliente de este despliegue.
// Vercel conserva los permisos de la solicitud y no añade claves del servidor.
const origin = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '')
const resources = [...erpTables, ...erpProcedures.map(name => 'rpc/' + name)]
const dataRoutes = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(origin || '')
  ? resources.map(resource => ({
      source: '/erp-verificacion/' + resource,
      destination: origin + '/rest/v1/' + resource,
    })).concat({
      source: '/erp-verificacion/logout',
      destination: origin + '/auth/v1/logout?scope=local',
    })
  : []

export const config = {
  headers: ['/', '/login', '/acceso', '/index.html', '/erp-verificacion/(.*)'].map(source => ({
    source,
    headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
  })),
  rewrites: [
    ...dataRoutes,
    { source: '/(.*)', destination: '/index.html' },
  ],
}
