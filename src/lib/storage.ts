import type { Experiment, LabRecord, Session } from '../types'
import { createDemoExperiment } from './builtin'

const KEYS = {
  experiments: 'labecho:experiments:v1',
  records: 'labecho:records:v1',
  activeSession: 'labecho:active-session:v1',
} as const

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    // 隐私模式或存储已满时不阻断实验，页面内状态仍然可用
    console.warn('[LabEcho] 本地存储写入失败，数据可能无法在刷新后保留')
    return false
  }
}

/** 读取实验列表，并保证内置示范实验始终存在 */
export function loadExperiments(): Experiment[] {
  const experiments = readJSON<Experiment[]>(KEYS.experiments, [])
  const alive = Array.isArray(experiments) ? experiments : []
  if (!alive.some((exp) => exp.builtin && exp.id === 'demo-sample-appearance')) {
    const demo = createDemoExperiment()
    const next = [demo, ...alive]
    writeJSON(KEYS.experiments, next)
    return next
  }
  return alive
}

export function saveExperiments(experiments: Experiment[]): void {
  writeJSON(KEYS.experiments, experiments)
}

export function findExperiment(id: string): Experiment | undefined {
  return loadExperiments().find((exp) => exp.id === id)
}

export function saveExperiment(experiment: Experiment): void {
  const all = loadExperiments()
  const index = all.findIndex((exp) => exp.id === experiment.id)
  if (index >= 0) {
    all[index] = experiment
  } else {
    all.unshift(experiment)
  }
  saveExperiments(all)
}

export function deleteExperiment(id: string): void {
  const all = loadExperiments().filter((exp) => exp.id !== id || exp.builtin)
  saveExperiments(all)
}

/** 一键重置示范实验状态：恢复内置 8 秒演示流程，保留历史记录 */
export function resetDemoExperiment(): Experiment {
  const demo = createDemoExperiment()
  const others = loadExperiments().filter((exp) => exp.id !== demo.id)
  saveExperiments([demo, ...others])
  const active = loadActiveSession()
  if (active?.experiment.id === demo.id) clearActiveSession()
  return demo
}

export function loadRecords(): LabRecord[] {
  const records = readJSON<LabRecord[]>(KEYS.records, [])
  return Array.isArray(records) ? records.sort((a, b) => b.startedAt - a.startedAt) : []
}

export function saveRecords(records: LabRecord[]): void {
  writeJSON(KEYS.records, records)
}

export function saveRecord(record: LabRecord): void {
  const all = loadRecords()
  const index = all.findIndex((item) => item.id === record.id)
  if (index >= 0) {
    all[index] = record
  } else {
    all.unshift(record)
  }
  saveRecords(all)
}

export function findRecord(id: string): LabRecord | undefined {
  return loadRecords().find((record) => record.id === id)
}

export function deleteRecord(id: string): void {
  saveRecords(loadRecords().filter((record) => record.id !== id))
}

export function loadActiveSession(): Session | null {
  const session = readJSON<Session | null>(KEYS.activeSession, null)
  if (!session || session.status !== 'active') return null
  return session
}

export function saveActiveSession(session: Session): void {
  writeJSON(KEYS.activeSession, session)
}

export function clearActiveSession(): void {
  try {
    localStorage.removeItem(KEYS.activeSession)
  } catch {
    // 忽略：清理失败不影响主流程
  }
}
