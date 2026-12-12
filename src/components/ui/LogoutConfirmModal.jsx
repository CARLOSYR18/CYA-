import { LogOut } from 'lucide-react'
import SessionDialog from './SessionDialog'

const roles = { superadmin: 'Super Admin', admin: 'Administrador', vendedor: 'Vendedor', empleado: 'Empleado' }

function AccountSummary({ user }) {
  const name = user.full_name?.trim() || user.email?.split('@')[0] || 'Usuario'
  const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  const role = user.is_platform_admin ? roles.superadmin : roles[user.role]
  return (
    <div className="session-account">
      <span className="session-avatar" aria-hidden="true">
        {initials}
        {user.avatar_url && (
          <img src={user.avatar_url} alt="" onError={event => { event.currentTarget.hidden = true }} />
        )}
      </span>
      <div className="session-account-info">
        <strong>{name}</strong>
        {user.email && <span>{user.email}</span>}
      </div>
      {role && <span className="session-account-role">{role}</span>}
    </div>
  )
}

export default function LogoutConfirmModal({ open, onClose, onConfirm, user, hasUnsavedChanges }) {
  if (!open) return null
  return (
    <SessionDialog
      tone="logout"
      icon={<LogOut size={25} />}
      title="¿Cerrar sesión?"
      description={hasUnsavedChanges
        ? 'Se perderán los cambios sin guardar y se cerrará tu sesión en este dispositivo.'
        : 'Se cerrará tu sesión solo en este dispositivo.'}
      cancelText="Cancelar"
      confirmText="Cerrar sesión"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      {user && <AccountSummary user={user} />}
    </SessionDialog>
  )
}
