/** 应用核心数据模型：实验、进行中的实验会话、生成的实验记录 */

export interface ExperimentStep {
  id: string
  /** 步骤标题，例如“静置观察” */
  title: string
  /** 操作说明，可为空 */
  detail: string
  /** 注意事项，可为空 */
  cautions?: string
  /** 计时秒数；留空表示本步不计时 */
  durationSec?: number
}

export interface Experiment {
  id: string
  name: string
  purpose: string
  steps: ExperimentStep[]
  /** 内置示范实验不可编辑、不可删除 */
  builtin?: boolean
  createdAt: number
  updatedAt: number
}

export type SessionEventType =
  | 'start'
  | 'step-start'
  | 'step-back'
  | 'timer-start'
  | 'timer-pause'
  | 'timer-resume'
  | 'timer-complete'
  | 'observation'
  | 'anomaly'
  | 'end'

export interface SessionEvent {
  id: string
  type: SessionEventType
  at: number
  stepIndex?: number
  text?: string
}

export type TimerStatus = 'running' | 'paused' | 'completed'

export interface SessionTimer {
  stepIndex: number
  durationSec: number
  /** 运行中：绝对结束时间戳；暂停时为 null */
  endsAt: number | null
  /** 暂停时保留的剩余毫秒 */
  remainingMs: number
  status: TimerStatus
}

export interface StepLog {
  index: number
  firstEnteredAt: number
  lastActiveAt: number
  timerPlannedSec?: number
  /** none 表示本步没有计时要求 */
  timerStatus: 'none' | TimerStatus
  timerRemainingMs?: number
}

export interface Session {
  id: string
  /** 实验快照：即使原实验被修改或删除，记录仍然真实可追溯 */
  experiment: Experiment
  startedAt: number
  endedAt?: number
  currentIndex: number
  currentStepStartedAt: number
  timer: SessionTimer | null
  events: SessionEvent[]
  stepLogs: StepLog[]
  status: 'active' | 'finished'
  recordId?: string
}

export interface RecordEntry {
  at: number
  stepIndex: number
  stepTitle: string
  text: string
}

export interface RecordStep {
  index: number
  title: string
  detail: string
  cautions?: string
  startedAt?: number
  endedAt?: number
  timerPlannedSec?: number
  timerStatus: 'none' | 'completed' | 'incomplete' | 'not-executed'
  timerRemainingMs?: number
}

/** 用户手动编辑记录时覆盖的文本 */
export interface RecordEdits {
  observations?: string
  anomalies?: string
  pending?: string
  notes?: string
}

export interface LabRecord {
  id: string
  sessionId: string
  experimentName: string
  purpose: string
  startedAt: number
  endedAt: number
  totalDurationMs: number
  steps: RecordStep[]
  observations: RecordEntry[]
  anomalies: RecordEntry[]
  pending: string[]
  events: SessionEvent[]
  edits?: RecordEdits
  createdAt: number
  updatedAt: number
}
