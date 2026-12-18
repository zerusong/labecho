import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  eyebrow?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  dark?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  wide = false,
  dark = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="关闭"
        onClick={onClose}
        className="absolute inset-0 bg-deep/60 backdrop-blur-[2px]"
      />
      <div
        className={`relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border shadow-instrument animate-rise sm:rounded-2xl ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        } ${
          dark
            ? 'border-edge bg-abyss text-ice'
            : 'border-ink/10 bg-white text-ink'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b px-5 py-4 ${
            dark ? 'border-edge' : 'border-ink/[0.08]'
          }`}
        >
          <div>
            {eyebrow && (
              <p
                className={`mb-1 font-mono text-[10px] uppercase tracking-[0.28em] ${
                  dark ? 'text-aqua/70' : 'text-steel'
                }`}
              >
                {eyebrow}
              </p>
            )}
            {title && <h2 className="text-lg font-semibold tracking-wide">{title}</h2>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭面板"
            className={`rounded-full p-2 transition ${
              dark ? 'text-ice/60 hover:bg-white/5 hover:text-ice' : 'text-steel hover:bg-ink/5'
            }`}
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && (
          <div
            className={`border-t px-5 py-4 pb-safe ${
              dark ? 'border-edge bg-deep/40' : 'border-ink/[0.08] bg-mist/60'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      eyebrow="请确认操作"
      title={title}
      footer={
        <div className="flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p className="text-[15px] leading-relaxed text-steel">{description}</p>
    </Modal>
  )
}
