export type AIAnalysisMode = 'ai' | 'local'

export interface StepSource {
  documentName: string
  section?: string
  excerpt: string
  page?: number
}

export interface AIStepDraft {
  id: string
  title: string
  detail: string
  durationSec?: number
  cautions: string
  needsReview: boolean
  reviewReasons: string[]
  source?: StepSource
  selected: boolean
}

export interface AIExperimentDraft {
  name: string
  purpose: string
  steps: AIStepDraft[]
  warnings: string[]
  safetyNotes: string[]
  blocked: boolean
  mode: AIAnalysisMode
  documentName: string
  sourceText: string
  pages?: string[]
  sectionTitle?: string
  overviewSections?: string[]
}

export interface ImportedStepPayload {
  title: string
  detail: string
  durationSec?: number
  cautions?: string
}

export interface ImportedExperimentPayload {
  name: string
  purpose: string
  steps: ImportedStepPayload[]
}

export type ImportMode = 'append' | 'replace'

export interface ParsedDocument {
  fileName: string
  fileSize: number
  fileType: string
  text: string
  pages?: string[]
  warning?: string
  isSample?: boolean
}

export interface TextSection {
  id: string
  title: string
  kind:
    | 'name'
    | 'purpose'
    | 'methods'
    | 'observation'
    | 'cautions'
    | 'results'
    | 'other'
  start: number
  end: number
}

export interface ExperimentSegment {
  id: string
  name: string
  start: number
  end: number
}

export interface StructureInspection {
  sections: TextSection[]
  experiments: ExperimentSegment[]
  highRisk: boolean
  suggestedName: string
}

export interface AIServiceStatus {
  configured: boolean
  mode: AIAnalysisMode
  model?: string | null
  maxInputChars?: number
  unreachable?: boolean
}

export interface AIRawStepSource {
  section?: string
  excerpt?: string
  page?: number
}

export interface AIRawStep {
  title?: string
  detail?: string
  durationSec?: number | null
  cautions?: string
  needsReview?: boolean
  reviewReasons?: string[]
  source?: AIRawStepSource
}

export interface AIRequestResult {
  name: string
  purpose: string
  blocked: boolean
  steps: AIRawStep[]
  warnings: string[]
  safetyNotes: string[]
}

export const ANALYSIS_STAGE_LABELS = [
  '正在读取文档……',
  '正在识别文档结构……',
  '正在提取实验信息……',
  '正在整理实验步骤……',
  '正在核对原文依据……',
  '正在生成预览……',
] as const
