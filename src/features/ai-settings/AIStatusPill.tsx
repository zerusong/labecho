import type { AIModelStatus } from './types'
import { MODEL_STATUS_LABELS } from './types'

const STATUS_STYLES: Record<AIModelStatus, { dot: string; pill: string }> = {
  local: { dot: 'bg-steel/45', pill: 'border-ink/10 bg-mist text-steel' },
  unconfigured: { dot: 'bg-amber', pill: 'border-amber/30 bg-amber/[0.08] text-[#8A5A12]' },
  locked: { dot: 'bg-amber', pill: 'border-amber/30 bg-amber/[0.08] text-[#8A5A12]' },
  configured: { dot: 'bg-amber', pill: 'border-amber/30 bg-amber/[0.08] text-[#8A5A12]' },
  connected: { dot: 'bg-[#2F9E6E]', pill: 'border-[#2F9E6E]/25 bg-[#2F9E6E]/[0.08] text-[#237552]' },
  error: { dot: 'bg-coral', pill: 'border-coral/30 bg-coral/[0.08] text-[#A83C32]' },
}

export function AIStatusPill({
  status,
  className = '',
}: {
  status: AIModelStatus
  className?: string
}) {
  const style = STATUS_STYLES[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] leading-none ${style.pill} ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
      {MODEL_STATUS_LABELS[status]}
    </span>
  )
}
