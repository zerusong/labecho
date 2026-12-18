import { createId } from '../../lib/id'
import { findPageForExcerpt } from './documentParser'
import type {
  AIExperimentDraft,
  AIStepDraft,
  ExperimentSegment,
  ParsedDocument,
  StepSource,
  StructureInspection,
  TextSection,
} from './types'

export const HIGH_RISK_PATTERN =
  /(病原微生物|病原体|致病菌|病毒培养|病毒感染|传染性|生物安全三级|生物安全四级|BSL[-\s]?[234]|剧毒|高毒|致死性|致癌物|致畸|放射性核素|放射性物质|易制爆|爆炸物|氰化物|叠氮化物|砷化物|汞蒸气|甲醛|苯酚|氯仿|强酸|强碱|安乐死|活体解剖|基因编辑|重组\s*DNA|pathogen|infectious|biosafety\s*level\s*[234]|BSL[-\s]?[234]|highly\s+toxic|lethal|carcinogen|radioactive|explosive|cyanide|formaldehyde|euthanasia|gene\s+editing|recombinant\s+DNA)/i

const HEADING_RULES: { kind: TextSection['kind']; pattern: RegExp }[] = [
  { kind: 'name', pattern: /^(?:\d+[.、]\s*)?(?:实验名称|实验题目|实验项目|项目名称|Title)\s*[:：]?\s*.*$/i },
  {
    kind: 'purpose',
    pattern:
      /^(?:\d+[.、]\s*)?(?:实验目的|实验目标|目的与要求|实验目的与要求|Purpose|Objective|Aim)\s*[:：]?\s*.*$/i,
  },
  {
    kind: 'methods',
    pattern:
      /^(?:\d+[.、]\s*)?(?:材料与方法|实验材料与方法|材料和方法|实验方法|方法与步骤|实验步骤|操作步骤|实验过程|实验内容|方法与操作|Methods?|Materials?\s+and\s+Methods?|Experimental\s+Procedures?|Procedures?|Protocol)\s*[:：]?\s*.*$/i,
  },
  {
    kind: 'observation',
    pattern:
      /^(?:\d+[.、]\s*)?(?:观察与记录|观察记录|观察要求|记录要求|观察指标|Observation|Observations?|Recording)\s*[:：]?\s*.*$/i,
  },
  {
    kind: 'cautions',
    pattern:
      /^(?:\d+[.、]\s*)?(?:注意事项|安全提示|安全注意事项|注意事项与安全|Precautions?|Safety\s+Notes?|Safety)\s*[:：]?\s*.*$/i,
  },
  {
    kind: 'results',
    pattern:
      /^(?:\d+[.、]\s*)?(?:实验结果|结果与分析|实验结果与分析|结果|讨论|结论|Results?|Discussion|Conclusions?)\s*[:：]?\s*.*$/i,
  },
  {
    kind: 'other',
    pattern:
      /^(?:\d+[.、]\s*)?(?:实验原理|原理|背景|引言|参考文献|Introduction|Background|References?)\s*[:：]?\s*.*$/i,
  },
]

const CAUTION_PATTERN =
  /(若|如果|如发现|注意|避免|不得|严禁|小心|防止|确保|warning|caution|avoid|do not|must not|ensure)/i
const ACTION_START_PATTERN =
  /^(核对|检查|将|把|放置|取|加入|混合|观察|记录|静置|等待|测量|标记|清洗|整理|打开|关闭|调节|设置|采集|计算|称取|量取|滴加|离心|孵育|培养|染色|固定|切片|称量|prepare|place|add|mix|observe|record|wait|incubate|measure|label|transfer|wash|centrifuge|set|adjust|collect|check|ensure|pipette|heat|cool|store|examine|compare)/i
const RESULT_SENTENCE_PATTERN =
  /(结果显示|结果表明|由此可见|数据表明|我们发现|显著性差异|results?\s+(show|indicate|suggest)|we\s+found|was\s+observed|were\s+observed|in\s+conclusion)/i

const CONNECTOR_PATTERN =
  /^(首先|随后|然后|接着|之后|最后|其次|先|再|next|then|first|second|finally|afterwards|after\s+that)[，,、\s]*/i

const ENGLISH_VERB_MAP: [RegExp, string][] = [
  [/^(observe|examine|inspect)/i, '观察'],
  [/^(record|note|document)/i, '记录'],
  [/^(label|mark|tag)/i, '标记'],
  [/^(place|put|position)/i, '放置'],
  [/^(add|pipette|inject)/i, '加入'],
  [/^(mix|stir|vortex)/i, '混合'],
  [/^(wash|rinse)/i, '洗涤'],
  [/^(centrifuge|spin)/i, '离心'],
  [/^(incubate|incubation)/i, '孵育'],
  [/^(measure|determine|quantify)/i, '测量'],
  [/^(transfer|move)/i, '移取'],
  [/^(prepare|set\s+up)/i, '准备'],
  [/^(check|verify|confirm|ensure)/i, '核对'],
  [/^(heat|warm)/i, '加热'],
  [/^(cool|chill)/i, '冷却'],
  [/^(store|keep)/i, '保存'],
  [/^(compare)/i, '比较'],
]

function normalizeText(value: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function headingForLine(line: string): TextSection['kind'] | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.length > 60) return null
  for (const rule of HEADING_RULES) {
    if (rule.pattern.test(trimmed)) return rule.kind
  }
  return null
}

export function detectSections(text: string): TextSection[] {
  const source = normalizeText(text)
  const lines = source.split('\n')
  const headings: { title: string; kind: TextSection['kind']; start: number }[] = []
  let offset = 0

  for (const line of lines) {
    const kind = headingForLine(line)
    if (kind) {
      headings.push({ title: line.trim().replace(/^#+\s*/, ''), kind, start: offset })
    }
    offset += line.length + 1
  }

  return headings.map((heading, index) => ({
    id: createId('section'),
    title: heading.title.slice(0, 80),
    kind: heading.kind,
    start: heading.start,
    end: index + 1 < headings.length ? headings[index + 1].start : source.length,
  }))
}

export function sectionBody(text: string, section: TextSection): string {
  const slice = normalizeText(text).slice(section.start, section.end)
  const lineBreak = slice.indexOf('\n')
  const firstLine = lineBreak >= 0 ? slice.slice(0, lineBreak) : slice
  const colonContent = firstLine.match(/[:：]\s*(.+)$/)?.[1]?.trim() ?? ''
  const rest = lineBreak >= 0 ? slice.slice(lineBreak + 1) : ''
  return [colonContent, rest.trim()].filter(Boolean).join('\n').trim()
}

function findInlineField(text: string, labels: string[]): string {
  const pattern = new RegExp(
    `^\\s*(?:\\d+[.、]\\s*)?(?:${labels.join('|')})\\s*[:：]\\s*(.+)$`,
    'im',
  )
  return text.match(pattern)?.[1]?.trim() ?? ''
}

export function detectExperimentSegments(text: string): ExperimentSegment[] {
  const source = normalizeText(text)
  const lines = source.split('\n')
  const found: { name: string; start: number }[] = []
  let offset = 0

  for (const line of lines) {
    const trimmed = line.trim()
    const chinese = trimmed.match(
      /^(?:\d+[.、]\s*)?(?:实验|试验|项目)\s*([一二三四五六七八九十百\d]+)\s*[：:、.\-—\s]\s*(.{0,90})$/i,
    )
    const english = trimmed.match(
      /^(?:\d+[.、]\s*)?(?:Experiment|Study|Protocol)\s+([0-9]+|[IVX]+)\s*[：:.\-—\s]\s*(.{0,90})$/i,
    )
    const match = chinese || english
    if (match) {
      const name = match[2]?.trim() || `实验 ${match[1]}`
      found.push({ name, start: offset })
    }
    offset += line.length + 1
  }

  if (found.length < 2) return []
  return found.map((item, index) => ({
    id: createId('exp-segment'),
    name: item.name.slice(0, 80),
    start: item.start,
    end: index + 1 < found.length ? found[index + 1].start : source.length,
  }))
}

function suggestedNameFromText(text: string, sections: TextSection[]): string {
  const inline = findInlineField(text, ['实验名称', '实验题目', '实验项目', '项目名称', 'Title'])
  if (inline) return inline.slice(0, 120)
  const nameSection = sections.find((section) => section.kind === 'name')
  if (nameSection) {
    const body = sectionBody(text, nameSection).split('\n')[0]?.trim()
    if (body) return body.slice(0, 120)
  }
  const firstLine = text.split('\n').map((line) => line.trim()).find(Boolean)
  if (firstLine && firstLine.length <= 60 && /实验|Experiment|Protocol|Study/i.test(firstLine)) {
    return firstLine.slice(0, 120)
  }
  return ''
}

export function inspectText(text: string): StructureInspection {
  const sections = detectSections(text)
  return {
    sections,
    experiments: detectExperimentSegments(text),
    highRisk: HIGH_RISK_PATTERN.test(text),
    suggestedName: suggestedNameFromText(text, sections),
  }
}

function parseChineseNumber(value: string): number | null {
  const normalized = value.trim()
  if (!normalized) return null
  if (normalized === '半') return 0.5
  if (/^\d+(?:\.\d+)?$/.test(normalized)) return Number(normalized)
  const digits: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  }
  if (normalized === '十') return 10
  if (normalized.includes('十')) {
    const [left, right] = normalized.split('十')
    const tens = left ? digits[left] ?? 0 : 1
    const ones = right ? digits[right] ?? 0 : 0
    return tens * 10 + ones
  }
  if (normalized.length === 1 && normalized in digits) return digits[normalized]
  return null
}

function unitToSeconds(unit: string): number | null {
  const normalized = unit.toLowerCase()
  if (normalized.startsWith('秒') || normalized === 's' || normalized.startsWith('sec')) return 1
  if (normalized.startsWith('分') || normalized.startsWith('min')) return 60
  if (normalized.startsWith('小时') || normalized.startsWith('hour') || normalized === 'h' || normalized.startsWith('hr')) return 3600
  return null
}

export interface DurationDetection {
  seconds?: number
  ambiguous: boolean
  raw?: string
  reason?: string
}

export function detectDuration(sentence: string): DurationDetection {
  const rangePattern =
    /([0-9]+(?:\.[0-9]+)?|[一二三四五六七八九十两半百]+)\s*(?:-|~|～|—|–|至|到)\s*([0-9]+(?:\.[0-9]+)?|[一二三四五六七八九十两半百]+)\s*(秒钟?|分钟?|小时|min(?:ute)?s?|seconds?|secs?|hours?|hrs?|h)(?![a-z])/gi
  const rangeMatches = [...sentence.matchAll(rangePattern)]
  if (rangeMatches.length > 0) {
    return {
      ambiguous: true,
      raw: rangeMatches[0][0],
      reason: '原文给出的是时间范围，请人工确认具体计时时长',
    }
  }

  const singlePattern =
    /([0-9]+(?:\.[0-9]+)?|[一二三四五六七八九十两半百]+)\s*(秒钟?|分钟?|小时|min(?:ute)?s?|seconds?|secs?|hours?|hrs?|h)(?![a-z])/gi
  const matches = [...sentence.matchAll(singlePattern)]
  if (matches.length === 0) return { ambiguous: false }

  const values = matches
    .map((match) => {
      const amount = parseChineseNumber(match[1])
      const unit = unitToSeconds(match[2])
      if (amount === null || unit === null) return null
      return { seconds: amount * unit, raw: match[0] }
    })
    .filter((item): item is { seconds: number; raw: string } => Boolean(item))

  if (values.length === 0) return { ambiguous: false }
  const unique = [...new Set(values.map((item) => Math.round(item.seconds)))]
  if (unique.length > 1) {
    return {
      ambiguous: true,
      raw: values.map((item) => item.raw).join(' / '),
      reason: '原文包含多个不同的时长，请人工确认',
    }
  }

  const seconds = unique[0]
  if (seconds < 1) {
    return { ambiguous: true, raw: values[0].raw, reason: '识别到的时长小于 1 秒，请人工确认' }
  }
  if (seconds > 3600) {
    return { ambiguous: true, raw: values[0].raw, reason: '时长超过 1 小时，请人工确认是否需要计时' }
  }
  return { seconds, ambiguous: false, raw: values[0].raw }
}

function splitSentences(block: string): string[] {
  const withLineBreaks = normalizeText(block)
    .replace(/\s+(?=\d{1,2}[.、)）]\s*)/g, '\n')
    .replace(/(?<=[.!?])\s+(?=[A-Z])/g, '\n')
  const rough = withLineBreaks
    .split(/\n+/)
    .flatMap((line) => line.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) ?? [])
    .map((line) => line.replace(/^\s*(?:\d{1,2}[.、)）]|[-*•])\s*/, '').trim())
    .filter(Boolean)

  const merged: string[] = []
  rough.forEach((sentence) => {
    if (merged.length > 0 && sentence.length < 6) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${sentence}`.trim()
    } else {
      merged.push(sentence)
    }
  })
  return merged
}

function cleanForTitle(value: string): string {
  return value
    .replace(/^\s*(?:\d{1,2}[.、)）]|[-*•])\s*/, '')
    .replace(/[*_`#]/g, '')
    .replace(CONNECTOR_PATTERN, '')
    .replace(/[（(][^）)]{0,40}[）)]/g, '')
    .replace(/[A-Za-z0-9一二三四五六七八九十]+组(?:与|和)[A-Za-z0-9一二三四五六七八九十]+组/g, '')
    .replace(/\d+(?:\.\d+)?\s*(?:秒|分钟|分|小时|s|sec|min|h)[^，,。；;]{0,3}后/gi, '')
    .replace(/^(将|把)\s*/, '')
    .replace(/^根据[^，,。；;]{0,30}[，,]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function makeTitle(sentence: string): string {
  const cleaned = cleanForTitle(sentence)
  const firstClause = cleaned.split(/[，,；;。]/)[0]?.trim() ?? ''
  const candidate = firstClause || cleaned
  if (!candidate) return '待确认步骤'
  if (/^[A-Za-z]/.test(candidate)) {
    for (const [pattern, zh] of ENGLISH_VERB_MAP) {
      if (pattern.test(candidate)) {
        const rest = candidate.replace(pattern, '').trim().replace(/^(the|a|an)\s+/i, '')
        const object = rest.split(/\s+/).slice(0, 6).join(' ')
        return `${zh} ${object}`.trim().slice(0, 40)
      }
    }
    return candidate.split(/\s+/).slice(0, 6).join(' ').slice(0, 40)
  }
  return candidate.length > 20 ? candidate.slice(0, 20) : candidate
}

function makeSpokenDetail(sentence: string): string {
  const withoutMarker = sentence
    .replace(/^\s*(?:\d{1,2}[.、)）]|[-*•])\s*/, '')
    .replace(/[*_`#]/g, '')
    .replace(CONNECTOR_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!withoutMarker) return ''
  return /[。！？!?]$/.test(withoutMarker) ? withoutMarker : `${withoutMarker}。`
}

function extractCautions(sentence: string): string {
  return sentence
    .split(/[，,；;]/)
    .map((clause) => clause.trim())
    .filter((clause) => clause && CAUTION_PATTERN.test(clause))
    .join('，')
    .slice(0, 300)
}

function buildSource(
  documentName: string,
  section: string | undefined,
  excerpt: string,
  pages?: string[],
): StepSource {
  return {
    documentName,
    section,
    excerpt: excerpt.slice(0, 1200),
    page: findPageForExcerpt(pages, excerpt),
  }
}

function extractPurpose(text: string, sections: TextSection[]): string {
  const inline = findInlineField(text, [
    '实验目的',
    '实验目标',
    '目的与要求',
    '实验目的与要求',
    'Purpose',
    'Objective',
    'Aim',
  ])
  if (inline) return inline.slice(0, 600)
  const purposeSection = sections.find((section) => section.kind === 'purpose')
  if (purposeSection) {
    const body = sectionBody(text, purposeSection)
    if (body) return body.split(/\n{2,}/)[0].slice(0, 600)
  }
  return ''
}

function isHeadingOrMetadata(sentence: string): boolean {
  const trimmed = sentence.trim()
  if (!trimmed) return true
  if (headingForLine(trimmed)) return true
  return /^(实验名称|实验目的|实验过程|实验步骤|材料与方法|实验方法|观察记录|注意事项|参考文献|References?)\s*[:：]?\s*$/i.test(
    trimmed,
  )
}

function sentenceOffset(text: string, sentence: string, cursor: number): number {
  const index = text.indexOf(sentence, cursor)
  return index >= 0 ? index : cursor
}

function sectionTitleAt(sections: TextSection[], offset: number, fallback?: string): string {
  const found = sections.find((section) => offset >= section.start && offset < section.end)
  if (!found) return fallback || '正文'
  return found.title.replace(/\s*[:：]\s*$/, '')
}

interface BuildOptions {
  text: string
  documentName: string
  pages?: string[]
  sections: TextSection[]
  methodsText: string
  methodsTitle?: string
  globalCautions: string[]
  highRisk: boolean
}

function buildLocalSteps(options: BuildOptions): AIStepDraft[] {
  const { text, documentName, pages, sections, methodsText, methodsTitle, globalCautions, highRisk } =
    options
  if (highRisk) return []

  const sentences = splitSentences(methodsText)
  const steps: AIStepDraft[] = []
  let cursor = 0

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim()
    if (!sentence || sentence.length < 5) continue
    if (isHeadingOrMetadata(sentence)) continue
    if (RESULT_SENTENCE_PATTERN.test(sentence)) continue

    const actionCandidate = sentence.replace(CONNECTOR_PATTERN, '')
    const isCautionOnly =
      CAUTION_PATTERN.test(sentence) &&
      !ACTION_START_PATTERN.test(actionCandidate) &&
      !/\d/.test(sentence)
    if (isCautionOnly && steps.length > 0) {
      const previous = steps[steps.length - 1]
      previous.cautions = [previous.cautions, extractCautions(sentence)]
        .filter(Boolean)
        .join('；')
        .slice(0, 400)
      continue
    }
    if (isCautionOnly) continue

    const offset = sentenceOffset(text, sentence, cursor)
    cursor = Math.max(cursor, offset + sentence.length)
    const duration = detectDuration(sentence)
    const title = makeTitle(sentence)
    const detail = makeSpokenDetail(sentence)
    const reviewReasons: string[] = []
    if (!detail) reviewReasons.push('未提取到操作说明')
    if (duration.ambiguous && duration.reason) reviewReasons.push(duration.reason)
    if (detail.length > 180) reviewReasons.push('操作说明较长，建议核对并精简播报内容')
    if (!/[。！？!?]$/.test(detail) && detail) {
      // detail 已补标点，此处仅保留防御性判断
    }

    const sourceSection = sectionTitleAt(sections, offset, methodsTitle)
    const excerpt = sentence.slice(0, 1200)
    steps.push({
      id: createId('ai-step'),
      title,
      detail,
      durationSec: duration.seconds,
      cautions: extractCautions(sentence),
      needsReview: reviewReasons.length > 0,
      reviewReasons,
      source: buildSource(documentName, sourceSection, excerpt, pages),
      selected: true,
    })

    if (steps.length >= 30) break
  }

  if (steps.length > 0 && globalCautions.length > 0) {
    const last = steps[steps.length - 1]
    last.cautions = [last.cautions, ...globalCautions].filter(Boolean).join('；').slice(0, 400)
  }

  return steps
}

function collectCautions(text: string, sections: TextSection[]): string[] {
  const section = sections.find((item) => item.kind === 'cautions')
  if (!section) return []
  const body = sectionBody(text, section)
  return splitSentences(body)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 4)
    .slice(0, 4)
}

function buildBlockedResult(
  text: string,
  documentName: string,
  sections: TextSection[],
  name: string,
  purpose: string,
): AIExperimentDraft {
  const cautionSentences = collectCautions(text, sections)
  const riskSentences = splitSentences(text)
    .filter(
      (sentence) =>
        sentence.trim().length >= 6 &&
        HIGH_RISK_PATTERN.test(sentence) &&
        /(防护|安全|注意|禁止|避免|监督|培训|规程|risk|safety|caution|avoid|supervis)/i.test(sentence),
    )
    .slice(0, 4)
  return {
    name: name || '高风险文档概览',
    purpose,
    steps: [],
    warnings: [
      '检测到高风险实验内容，系统未生成可执行的操作步骤、计时任务或语音指导。',
      '如确需开展相关工作，请以实验室正式规程、风险评估与指导教师要求为准。',
    ],
    safetyNotes: [...cautionSentences, ...riskSentences].slice(0, 6),
    blocked: true,
    mode: 'local',
    documentName,
    sourceText: text,
    sectionTitle: sections.find((section) => section.kind === 'methods')?.title,
    overviewSections: sections
      .filter((section) => section.kind !== 'name' && section.kind !== 'purpose')
      .map((section) => section.title)
      .slice(0, 8),
  }
}

function joinMethodsText(text: string, sections: TextSection[]): { body: string; title?: string } {
  const methods = sections.filter((section) => section.kind === 'methods')
  if (methods.length > 0) {
    const body = methods
      .map((section) => sectionBody(text, section))
      .filter(Boolean)
      .join('\n\n')
    if (body.trim()) return { body, title: methods[0].title }
  }
  const observation = sections.filter((section) => section.kind === 'observation')
  if (observation.length > 0) {
    const body = observation
      .map((section) => sectionBody(text, section))
      .filter(Boolean)
      .join('\n\n')
    if (body.trim()) return { body, title: observation[0].title }
  }
  return { body: text, title: '正文' }
}

function nextFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()))
  }
  return Promise.resolve()
}

export interface LocalAnalyzeOptions {
  text: string
  documentName: string
  sectionTitle?: string
  pages?: string[]
  onStage?: (stage: number, detail?: string) => void
  isCancelled?: () => boolean
}

/**
 * 本地基础解析：规则提取，不等同于真实 AI 分析。
 * 只在原文中定位内容，不补充任何参数或结论。
 */
export async function analyzeLocally(options: LocalAnalyzeOptions): Promise<AIExperimentDraft> {
  const text = normalizeText(options.text).trim()
  const documentName = options.documentName || '未命名文档'
  const sections = detectSections(text)
  const name = suggestedNameFromText(text, sections)
  const purpose = extractPurpose(text, sections)

  options.onStage?.(0, '已读取用户选中的文本')
  await nextFrame()
  if (options.isCancelled?.()) throw new DOMException('分析已取消', 'AbortError')

  options.onStage?.(1, `识别到 ${sections.length} 个章节`)
  await nextFrame()
  if (options.isCancelled?.()) throw new DOMException('分析已取消', 'AbortError')

  if (HIGH_RISK_PATTERN.test(text)) {
    return buildBlockedResult(text, documentName, sections, name, purpose)
  }

  options.onStage?.(2, '正在按原文顺序提取操作句')
  await nextFrame()
  if (options.isCancelled?.()) throw new DOMException('分析已取消', 'AbortError')

  const { body: methodsText, title: methodsTitle } = joinMethodsText(text, sections)
  const globalCautions = collectCautions(text, sections)
  const steps = buildLocalSteps({
    text,
    documentName,
    pages: options.pages,
    sections,
    methodsText,
    methodsTitle: methodsTitle || options.sectionTitle,
    globalCautions,
    highRisk: false,
  })

  options.onStage?.(3, `整理出 ${steps.length} 个候选步骤`)
  await nextFrame()
  if (options.isCancelled?.()) throw new DOMException('分析已取消', 'AbortError')

  options.onStage?.(4, '正在核对原文摘录与页码')
  steps.forEach((step) => {
    if (step.source?.excerpt && !text.includes(step.source.excerpt.trim())) {
      step.needsReview = true
      step.reviewReasons = [...step.reviewReasons, '原文依据未能精确定位']
    }
  })
  await nextFrame()
  if (options.isCancelled?.()) throw new DOMException('分析已取消', 'AbortError')

  options.onStage?.(5, '正在生成预览')
  await nextFrame()

  const warnings: string[] = []
  if (!name) warnings.push('未识别到实验名称，请在导入前人工填写。')
  if (!purpose) warnings.push('未识别到明确的实验目的，请在导入前核对。')
  if (steps.length === 0) {
    warnings.push('未能从选中文本中识别出可导入的操作步骤，请调整或缩小分析范围。')
  }
  if (/[A-Za-z]{4,}/.test(methodsText)) {
    warnings.push('本地基础解析保留了英文原文，建议配置 AI 模型获得更自然的中文整理结果。')
  }
  globalCautions.forEach((caution) => warnings.push(`原文注意事项：${caution}`))

  return {
    name,
    purpose,
    steps,
    warnings,
    safetyNotes: [],
    blocked: false,
    mode: 'local',
    documentName,
    sourceText: text,
    pages: options.pages,
    sectionTitle: methodsTitle || options.sectionTitle,
    overviewSections: sections.map((section) => section.title).slice(0, 8),
  }
}

export interface FinalizeAIOptions {
  raw: {
    name: string
    purpose: string
    blocked: boolean
    steps: {
      title?: string
      detail?: string
      durationSec?: number | null
      cautions?: string
      needsReview?: boolean
      reviewReasons?: string[]
      source?: { section?: string; excerpt?: string; page?: number }
    }[]
    warnings: string[]
    safetyNotes: string[]
  }
  text: string
  documentName: string
  pages?: string[]
  sectionTitle?: string
  highRisk?: boolean
}

/** 校验并补齐 AI 返回结果：只接受原文中可定位的摘录，不保留无法验证的页码 */
export function finalizeAIResult(options: FinalizeAIOptions): AIExperimentDraft {
  const { raw, text, documentName, pages, sectionTitle } = options
  const highRisk = options.highRisk ?? HIGH_RISK_PATTERN.test(text)
  const blocked = raw.blocked || highRisk

  if (blocked) {
    return {
      name: raw.name || suggestedNameFromText(text, detectSections(text)),
      purpose: raw.purpose,
      steps: [],
      warnings: [
        ...raw.warnings,
        '该文档涉及高风险内容，未生成可执行步骤。',
      ],
      safetyNotes: raw.safetyNotes,
      blocked: true,
      mode: 'ai',
      documentName,
      sourceText: text,
      sectionTitle,
      overviewSections: detectSections(text).map((section) => section.title).slice(0, 8),
    }
  }

  const steps: AIStepDraft[] = raw.steps.map((step) => {
    const excerpt = (step.source?.excerpt || '').trim()
    const located = excerpt.length > 0 && text.includes(excerpt)
    const reviewReasons = [...(step.reviewReasons || [])]
    if (excerpt && !located) reviewReasons.push('原文摘录未能精确定位，请核对')
    if (!excerpt) reviewReasons.push('未提供原文依据')
    if (step.durationSec === null && /(秒|分钟|小时|min|second|hour)/i.test(step.detail || '')) {
      // 原文提到时间但 AI 明确未给出计时值，通常表示存在歧义
      reviewReasons.push('原文含时间信息但未确认具体计时值，请人工核对')
    }
    return {
      id: createId('ai-step'),
      title: step.title || '待确认步骤',
      detail: step.detail || '',
      durationSec: step.durationSec ?? undefined,
      cautions: step.cautions || '',
      needsReview: Boolean(step.needsReview) || reviewReasons.length > 0,
      reviewReasons: [...new Set(reviewReasons)].slice(0, 6),
      source: excerpt
        ? {
            documentName,
            section: step.source?.section || sectionTitle || '正文',
            excerpt,
            page: findPageForExcerpt(pages, excerpt),
          }
        : undefined,
      selected: true,
    }
  })

  const warnings = [...raw.warnings]
  if (!raw.name) warnings.push('AI 未给出实验名称，请人工填写。')
  if (steps.length === 0) warnings.push('AI 未返回可导入的步骤，请调整文本范围后重试。')

  return {
    name: raw.name,
    purpose: raw.purpose,
    steps,
    warnings,
    safetyNotes: raw.safetyNotes,
    blocked: false,
    mode: 'ai',
    documentName,
    sourceText: text,
    pages,
    sectionTitle,
  }
}

/** 给预览页使用：把文本里的摘录高亮切分 */
export function splitHighlight(text: string, excerpt?: string): { text: string; match: boolean }[] {
  if (!excerpt?.trim()) return [{ text, match: false }]
  const index = text.indexOf(excerpt)
  if (index < 0) return [{ text, match: false }]
  return [
    { text: text.slice(0, index), match: false },
    { text: excerpt, match: true },
    { text: text.slice(index + excerpt.length), match: false },
  ].filter((part) => part.text.length > 0)
}

export function documentLabel(parsed: ParsedDocument | null): string {
  return parsed?.fileName || '未命名文档'
}
