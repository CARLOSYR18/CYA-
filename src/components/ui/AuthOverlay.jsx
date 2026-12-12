import SessionDialog from './SessionDialog'

export default function AuthOverlay({ transition }) {
  if (!transition) return null
  const leaving = transition.type === 'logout'

  return (
    <SessionDialog
      tone="progress"
      icon={<img src="/logo.png" width="52" height="52" alt="" />}
      title={transition.title || (leaving ? 'Cerrando sesión' : 'Iniciando sesión')}
      description={transition.subtitle || (leaving
        ? 'Estamos cerrando tu sesión en este dispositivo.'
        : 'Estamos preparando tu espacio de trabajo.')}
    />
  )
}
