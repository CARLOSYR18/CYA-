import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import './SessionDialog.css'

const useDialogEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect

// El diálogo nativo mantiene el foco dentro de la ventana y lo devuelve al cerrar.
export default function SessionDialog({
  title, description, icon, children, onClose, onConfirm, cancelText, confirmText, tone,
}) {
  const dialog = useRef(null)
  const id = useId()
  const busy = !onClose

  useDialogEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  const content = (
    <dialog
      ref={dialog}
      className={`session-dialog session-dialog--${tone}`}
      aria-labelledby={id}
      aria-describedby={id + '-description'}
      aria-modal="true"
      onCancel={event => {
        event.preventDefault()
        onClose?.()
      }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className="session-dialog-body">
        <div className="session-dialog-symbol" aria-hidden="true">{icon}</div>
        <div role={busy ? 'status' : undefined} aria-atomic={busy || undefined}>
          <h2 id={id}>{title}</h2>
          <p id={id + '-description'}>{description}</p>
        </div>
        {children}
        {!busy && (
          <>
            <div className="session-dialog-actions">
              <button type="button" onClick={onClose}>{cancelText}</button>
              <button type="button" className="session-dialog-confirm" onClick={onConfirm}>
                {confirmText}
              </button>
            </div>
            <button type="button" className="session-dialog-close" aria-label="Cerrar aviso" onClick={onClose}>
              <X size={19} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </dialog>
  )

  return typeof document === 'undefined' ? content : createPortal(content, document.body)
}
