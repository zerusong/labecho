import type { Experiment, ExperimentStep, Session, SessionEvent, SessionEventType, SessionTimer } from '../types'
import { createId } from './id'

export function makeEvent(
  type: SessionEventType,
  stepIndex?: number,
  text?: string,
  at = Date.now(),
): SessionEvent {
  return { id: createId('evt'), type, at, stepIndex, text }
}

function createTimer(stepIndex: number, step: ExperimentStep, now: number): SessionTimer | null {
  if (!step.durationSec || step.durationSec <= 0) return null
  return {
    stepIndex,
    durationSec: step.durationSec,
    endsAt: now + step.durationSec * 1000,
    remainingMs: step.durationSec * 1000,
    status: 'running',
  }
}

/** 新建会话，并自动进入第 1 步 */
export function createSession(experiment: Experiment): Session {
  const now = Date.now()
  const first = experiment.steps[0]
  const timer = first ? createTimer(0, first, now) : null
  const events: SessionEvent[] = [makeEvent('start', undefined, '实验开始', now)]
  if (first) {
    events.push(makeEvent('step-start', 0, `第 1 步：${first.title}`, now))
    if (timer) {
      events.push(makeEvent('timer-start', 0, `计时 ${timer.durationSec} 秒`, now))
    }
  }
  return {
    id: createId('session'),
    experiment,
    startedAt: now,
    currentIndex: 0,
    currentStepStartedAt: now,
    timer,
    events,
    stepLogs: first
      ? [
          {
            index: 0,
            firstEnteredAt: now,
            lastActiveAt: now,
            timerPlannedSec: first.durationSec,
            timerStatus: timer ? 'running' : 'none',
            timerRemainingMs: timer ? timer.remainingMs : undefined,
          },
        ]
      : [],
    status: 'active',
  }
}

/** 离开当前步骤时结算该步骤的计时状态 */
function settleCurrentStep(session: Session, now: number): Session {
  const stepLogs = session.stepLogs.map((log) => {
    if (log.index !== session.currentIndex) return log
    let timerStatus = log.timerStatus
    let timerRemainingMs = log.timerRemainingMs
    const timer = session.timer
    if (timer && timer.stepIndex === log.index) {
      if (timer.status === 'completed') {
        timerStatus = 'completed'
        timerRemainingMs = 0
      } else if (timer.status === 'running' && timer.endsAt) {
        timerStatus = 'paused'
        timerRemainingMs = Math.max(0, timer.endsAt - now)
      } else if (timer.status === 'paused') {
        timerStatus = 'paused'
        timerRemainingMs = timer.remainingMs
      }
    }
    return { ...log, lastActiveAt: now, timerStatus, timerRemainingMs }
  })
  return { ...session, stepLogs }
}

/** 进入指定步骤：记录时间、初始化或恢复计时 */
export function enterStep(session: Session, index: number, mode: 'next' | 'prev'): Session {
  const step = session.experiment.steps[index]
  if (!step) return session
  const now = Date.now()
  const settled = settleCurrentStep(session, now)
  const timer = createTimer(index, step, now)

  const existing = settled.stepLogs.find((log) => log.index === index)
  const stepLogs = existing
    ? settled.stepLogs.map((log) =>
        log.index === index
          ? {
              ...log,
              lastActiveAt: now,
              timerPlannedSec: step.durationSec,
              timerStatus: timer ? ('running' as const) : ('none' as const),
              timerRemainingMs: timer ? timer.remainingMs : undefined,
            }
          : log,
      )
    : [
        ...settled.stepLogs,
        {
          index,
          firstEnteredAt: now,
          lastActiveAt: now,
          timerPlannedSec: step.durationSec,
          timerStatus: timer ? ('running' as const) : ('none' as const),
          timerRemainingMs: timer ? timer.remainingMs : undefined,
        },
      ]

  const events = [
    ...settled.events,
    makeEvent(
      mode === 'prev' ? 'step-back' : 'step-start',
      index,
      `第 ${index + 1} 步：${step.title}`,
      now,
    ),
  ]
  if (timer) events.push(makeEvent('timer-start', index, `计时 ${timer.durationSec} 秒`, now))

  return {
    ...settled,
    currentIndex: index,
    currentStepStartedAt: now,
    timer,
    stepLogs,
    events,
  }
}

/** 当前步骤的播报文本 */
export function stepAnnouncement(step: ExperimentStep, index: number, total: number): string {
  const parts = [`第 ${index + 1} 步，共 ${total} 步。`, `${step.title}。`]
  if (step.detail) parts.push(step.detail)
  if (step.cautions) parts.push(`注意：${step.cautions}`)
  parts.push(
    step.durationSec
      ? `本步计时 ${step.durationSec} 秒，现在开始。`
      : '本步骤没有计时要求。',
  )
  return parts.join('')
}

export function remainingMs(timer: SessionTimer, now: number): number {
  if (timer.status === 'running' && timer.endsAt) return Math.max(0, timer.endsAt - now)
  if (timer.status === 'completed') return 0
  return Math.max(0, timer.remainingMs)
}

/** 结束会话前，把当前计时状态写入步骤日志 */
export function settleForFinish(session: Session, now: number): Session {
  return settleCurrentStep({ ...session, endedAt: now }, now)
}
