import { useEffect, type ReactNode } from 'react'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
  size?: 'md' | 'lg'
  /** Hide the built-in header (e.g. when the body renders its own richer header). */
  hideHeader?: boolean
}

export function Modal({ isOpen, onClose, title, children, size = 'md', hideHeader = false }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className={`modal-panel${size === 'lg' ? ' modal-panel--lg' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        {!hideHeader && (
          <div className="modal-header">
            <h2>{title}</h2>
            <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
        )}
        {hideHeader ? children : <div className="modal-body">{children}</div>}
      </div>
    </div>
  )
}
