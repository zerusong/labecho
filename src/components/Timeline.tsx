import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronDown } from 'lucide-react'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Flag,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  Timer,
  TriangleAlert,
} from 'lucide-react'
import type { SessionEvent, SessionEventType } from '../types'
import { formatClock } from '../lib/time'

const META: Record<SessionEventType, { label: string; icon: LucideIcon }> = {
  start: { label: '实验开始', icon: Play },
  'step-start': { label: '进入步骤', icon: ArrowRight },
  'step-back': { label: '返回步骤', icon: RotateCcw },
  'timer-start': { label: '计时开始', icon: Timer },
  'timer-pause': { label: '计时暂停', icon: Pause },
  'timer-resume': { label: '继续计时', icon: PlayCircle },
  'timer-complete': { label: '计时完成', icon: CheckCircle2 },
  observation: { label: '记录现象', icon: Eye },
  anomaly: { label: '异常记录', icon: TriangleAlert },
  end: { label: '实验结束', icon: Flag },
}

interface TimelineProps {
  events: SessionEvent[]
  dark?: boolean
  emptyText?: string
  collapsible?: boolean
}

const SECONDARY_EVENT_TYPES: SessionEventType[] = [
  'step-start',
  'step-back',
  'timer-start',
  'timer-pause',
  'timer-resume',
]

export function Timeline({
  events,
  dark = false,
  emptyText = '暂无记录',
  collapsible = false,
}: TimelineProps) {
  const [expanded, setExpanded] = useState(false)
  const secondaryCount = events.filter((event) =>
    SECONDARY_EVENT_TYPES.includes(event.type),
  ).length
  const visibleEvents =
    collapsible && !expanded
      ? events.filter((event) => !SECONDARY_EVENT_TYPES.includes(event.type))
      : events

  if (events.length === 0) {
    return (
      <p className={`text-sm ${dark ? 'text-ice/40' : 'text-steel'}`}>{emptyText}</p>
    )
  }

  return (
    <div>
      <ol className="relative">
        {visibleEvents.map((event, index) => {
        const meta = META[event.type]
        const Icon = meta.icon
        const isAnomaly = event.type === 'anomaly'
        const isObservation = event.type === 'observation'

        const iconStyle = isAnomaly
          ? dark
            ? 'border-amber/40 bg-amber/10 text-amber'
            : 'border-amber/50 bg-amber/10 text-[#B7791F]'
          : isObservation
            ? dark
              ? 'border-aqua/35 bg-aqua/10 text-aqua'
              : 'border-aqua-dim/30 bg-aqua/10 text-aqua-dim'
            : dark
              ? 'border-edge bg-panel text-ice/60'
              : 'border-ink/10 bg-mist text-steel'

        const isLast = index === events.length - 1
        const stepLabel =
          event.stepIndex !== undefined ? `第 ${event.stepIndex + 1} 步` : '全局'

        return (
          <li key={event.id} className="relative flex gap-3.5 pb-5 last:pb-0">
            <div className="flex flex-col items-center">
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${iconStyle}`}
              >
                <Icon size={15} strokeWidth={1.8} />
              </span>
              {!isLast && (
                <span
                  className={`mt-1 w-px flex-1 ${dark ? 'bg-edge' : 'bg-ink/10'}`}
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span
                  className={`text-[11px] font-medium tracking-[0.16em] ${
                    isAnomaly ? 'text-amber' : isObservation ? (dark ? 'text-aqua' : 'text-aqua-dim') : dark ? 'text-ice/50' : 'text-steel'
                  }`}
                >
                  {meta.label}
                </span>
                <span
                  className={`font-mono text-[13px] tabular-nums ${
                    dark ? 'text-ice/40' : 'text-steel/80'
                  }`}
                >
                  {formatClock(event.at)}
                </span>
                <span className={`text-[11px] ${dark ? 'text-ice/25' : 'text-steel/60'}`}>
                  {stepLabel}
                </span>
              </div>
              <p
                className={`mt-1 break-words text-[14px] leading-relaxed ${
                  isAnomaly
                    ? dark
                      ? 'font-medium text-amber'
                      : 'font-medium text-[#8A5A12]'
                    : isObservation
                      ? dark
                        ? 'text-ice/90'
                        : 'text-ink'
                      : dark
                        ? 'text-ice/60'
                        : 'text-steel'
                }`}
              >
                {event.text || meta.label}
              </p>
            </div>
          </li>
        )
      })}
      </ol>
      {collapsible && secondaryCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className={`no-print mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] transition ${
            dark
              ? 'border-edge text-ice/50 hover:text-ice'
              : 'border-ink/10 text-steel hover:border-ink/20 hover:text-ink'
          }`}
        >
          <ChevronDown size={12} className={expanded ? 'rotate-180' : ''} />
          {expanded ? '收起步骤与计时事件' : `展开 ${secondaryCount} 条步骤与计时事件`}
        </button>
      )}
    </div>
  )
}
