import { FileWarning } from 'lucide-react'
import SessionDialog from './SessionDialog'

export default function DiscardChangesModal({
  open,
  onClose,
  onConfirm,
  title = '¿Salir sin guardar?',
  description = 'Si sales ahora, perderás los cambios que aún no has guardado.',
  confirmText = 'Salir sin guardar',
  cancelText = 'Seguir editando',
}) {
  if (!open) return null
  return (
    <SessionDialog
      tone="discard"
      icon={<FileWarning size={26} />}
      title={title}
      description={description}
      cancelText={cancelText}
      confirmText={confirmText}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  )
}
