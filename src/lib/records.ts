import type { LabRecord, RecordEdits, RecordEntry, RecordStep, Session } from '../types'
import { formatClock, formatDuration, formatSeconds } from './time'
import { createId } from './id'

/** 根据真实会话时间轴生成结构化实验记录，不推断任何未记录的数据 */
export function buildRecord(session: Session): LabRecord {
  const endedAt = session.endedAt ?? Date.now()
  const totalDurationMs = Math.max(0, endedAt - session.startedAt)

  const steps: RecordStep[] = session.experiment.steps.map((step, index) => {
    const log = session.stepLogs.find((item) => item.index === index)
    if (!log) {
      return {
        index,
        title: step.title,
        detail: step.detail,
        cautions: step.cautions,
        timerPlannedSec: step.durationSec,
        timerStatus: 'not-executed',
      }
    }
    const timerStatus: RecordStep['timerStatus'] = !step.durationSec
      ? 'none'
      : log.timerStatus === 'completed'
        ? 'completed'
        : 'incomplete'
    let timerRemainingMs = log.timerRemainingMs
    if (timerStatus === 'incomplete' && timerRemainingMs === undefined && session.timer) {
      if (session.timer.stepIndex === index) {
        timerRemainingMs =
          session.timer.status === 'running' && session.timer.endsAt
            ? Math.max(0, session.timer.endsAt - endedAt)
            : session.timer.remainingMs
      }
    }
    return {
      index,
      title: step.title,
      detail: step.detail,
      cautions: step.cautions,
      startedAt: log.firstEnteredAt,
      endedAt: log.lastActiveAt,
      timerPlannedSec: step.durationSec,
      timerStatus,
      timerRemainingMs,
    }
  })

  const toEntry = (event: { at: number; stepIndex?: number; text?: string }): RecordEntry => {
    const stepIndex = event.stepIndex ?? 0
    return {
      at: event.at,
      stepIndex,
      stepTitle: session.experiment.steps[stepIndex]?.title ?? '未标注步骤',
      text: event.text ?? '',
    }
  }

  const observations = session.events
    .filter((event) => event.type === 'observation')
    .map(toEntry)
  const anomalies = session.events
    .filter((event) => event.type === 'anomaly')
    .map(toEntry)

  const pending: string[] = []
  steps.forEach((step) => {
    if (step.timerStatus === 'not-executed') {
      pending.push(`第 ${step.index + 1} 步「${step.title}」未执行。`)
    } else if (step.timerStatus === 'incomplete' && step.timerPlannedSec) {
      const remain = step.timerRemainingMs ? `，剩余 ${Math.ceil(step.timerRemainingMs / 1000)} 秒` : ''
      pending.push(
        `第 ${step.index + 1} 步「${step.title}」计划计时 ${formatSeconds(
          step.timerPlannedSec,
        )}，实际未完成${remain}。`,
      )
    }
  })
  if (observations.length === 0) {
    pending.push('本次实验未记录实验现象，请补充观察结果。')
  }
  pending.push('实验结论需结合正式操作规程、原始数据与指导教师意见人工补充。')
  pending.push('如需提交实验报告，请补充实验人、班级、同组人员等信息。')

  return {
    id: createId('record'),
    sessionId: session.id,
    experimentName: session.experiment.name,
    purpose: session.experiment.purpose,
    startedAt: session.startedAt,
    endedAt,
    totalDurationMs,
    steps,
    observations,
    anomalies,
    pending,
    events: session.events,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

export interface EffectiveSections {
  observations: string[]
  anomalies: string[]
  pending: string[]
  notes: string
}

function splitEdited(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/** 合并用户编辑内容与自动生成内容 */
export function getEffectiveSections(record: LabRecord): EffectiveSections {
  const edits: RecordEdits = record.edits ?? {}
  return {
    observations:
      edits.observations !== undefined
        ? splitEdited(edits.observations)
        : record.observations.map(
            (item) => `[${formatClock(item.at)} · 第 ${item.stepIndex + 1} 步] ${item.text}`,
          ),
    anomalies:
      edits.anomalies !== undefined
        ? splitEdited(edits.anomalies)
        : record.anomalies.map(
            (item) => `[${formatClock(item.at)} · 第 ${item.stepIndex + 1} 步] ${item.text}`,
          ),
    pending: edits.pending !== undefined ? splitEdited(edits.pending) : record.pending,
    notes: edits.notes ?? '',
  }
}

export function timerText(step: RecordStep): string {
  if (step.timerStatus === 'not-executed') return '未执行'
  if (!step.timerPlannedSec) return '无计时要求'
  if (step.timerStatus === 'completed') return `计划 ${formatSeconds(step.timerPlannedSec)}，已完成`
  const remain = step.timerRemainingMs
    ? `，剩余 ${Math.ceil(step.timerRemainingMs / 1000)} 秒`
    : ''
  return `计划 ${formatSeconds(step.timerPlannedSec)}，未完成${remain}`
}

export function recordToPlainText(record: LabRecord): string {
  const sections = getEffectiveSections(record)
  const lines: string[] = []
  lines.push(`《${record.experimentName}》实验记录`)
  lines.push('')
  lines.push(`实验日期：${new Date(record.startedAt).toLocaleDateString('zh-CN')}`)
  lines.push(`实验开始：${formatClock(record.startedAt)}`)
  lines.push(`实验结束：${formatClock(record.endedAt)}`)
  lines.push(`实验总耗时：${formatDuration(record.totalDurationMs)}`)
  lines.push(`实验目的：${record.purpose || '未填写'}`)
  lines.push('')
  lines.push('一、实际操作步骤')
  record.steps.forEach((step) => {
    const start = step.startedAt ? formatClock(step.startedAt) : '未执行'
    const end = step.endedAt ? formatClock(step.endedAt) : '—'
    lines.push(`${step.index + 1}. ${step.title}`)
    if (step.detail) lines.push(`   操作说明：${step.detail}`)
    if (step.cautions) lines.push(`   注意事项：${step.cautions}`)
    lines.push(`   时间：${start} — ${end}；计时：${timerText(step)}`)
  })
  lines.push('')
  lines.push('二、实验现象')
  if (sections.observations.length === 0) lines.push('未记录')
  sections.observations.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('三、异常情况')
  if (sections.anomalies.length === 0) lines.push('未记录异常情况')
  sections.anomalies.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('四、待补充内容')
  if (sections.pending.length === 0) lines.push('无')
  sections.pending.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('五、备注')
  lines.push(sections.notes.trim() || '未填写')
  lines.push('')
  lines.push(
    '说明：本记录由实验台分身 LabEcho 依据实际操作时间轴自动生成，未记录的数据均明确标注，不包含推测或编造内容。',
  )
  lines.push(
    '安全提示：本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。',
  )
  return lines.join('\n')
}

export function recordToMarkdown(record: LabRecord): string {
  const sections = getEffectiveSections(record)
  const lines: string[] = []
  lines.push(`# 实验记录：${record.experimentName}`)
  lines.push('')
  lines.push(`- **实验日期**：${new Date(record.startedAt).toLocaleDateString('zh-CN')}`)
  lines.push(`- **实验开始**：${formatClock(record.startedAt)}`)
  lines.push(`- **实验结束**：${formatClock(record.endedAt)}`)
  lines.push(`- **实验总耗时**：${formatDuration(record.totalDurationMs)}`)
  lines.push(`- **实验目的**：${record.purpose || '未填写'}`)
  lines.push('')
  lines.push('## 一、实际操作步骤')
  lines.push('')
  record.steps.forEach((step) => {
    lines.push(`### ${step.index + 1}. ${step.title}`)
    lines.push('')
    if (step.detail) lines.push(`- 操作说明：${step.detail}`)
    if (step.cautions) lines.push(`- 注意事项：${step.cautions}`)
    lines.push(
      `- 开始时间：${step.startedAt ? formatClock(step.startedAt) : '未执行'}`,
    )
    lines.push(`- 结束时间：${step.endedAt ? formatClock(step.endedAt) : '未执行'}`)
    lines.push(`- 计时情况：${timerText(step)}`)
    lines.push('')
  })
  lines.push('## 二、实验现象')
  lines.push('')
  if (sections.observations.length === 0) lines.push('未记录')
  sections.observations.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('## 三、异常情况')
  lines.push('')
  if (sections.anomalies.length === 0) lines.push('未记录异常情况')
  sections.anomalies.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('## 四、待补充内容')
  lines.push('')
  if (sections.pending.length === 0) lines.push('无')
  sections.pending.forEach((item) => lines.push(`- ${item}`))
  lines.push('')
  lines.push('## 五、备注')
  lines.push('')
  lines.push(sections.notes.trim() || '未填写')
  lines.push('')
  lines.push('---')
  lines.push('')
  lines.push(
    '> 本记录由实验台分身 LabEcho 依据实际操作时间轴自动生成，未记录的数据均明确标注，不包含推测或编造内容。',
  )
  lines.push('>')
  lines.push(
    '> 安全提示：本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。',
  )
  return lines.join('\n')
}
