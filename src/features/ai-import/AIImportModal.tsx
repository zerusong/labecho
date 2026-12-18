import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Check,
  ChevronRight,
  FileText,
  FileUp,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type {
  AIAnalysisMode,
  AIExperimentDraft,
  ImportMode,
  ImportedExperimentPayload,
  ParsedDocument,
  TextSection,
} from './types'
import { extractDocument, fileTypeLabel, formatFileSize, isAcceptedFileName } from './documentParser'
import {
  HIGH_RISK_PATTERN,
  analyzeLocally,
  finalizeAIResult,
  inspectText,
} from './localAnalyzer'
import { AIServiceError, requestAIAnalysis } from './aiClient'
import { SAMPLE_DOCUMENT_NAME, SAMPLE_DOCUMENT_TEXT } from './sampleDocument'
import { AIImportProgress } from './AIImportProgress'
import { AIImportPreview } from './AIImportPreview'
import { useAISettings } from '../ai-settings/AISettingsContext'
import { AISettingsModal } from '../ai-settings/AISettingsModal'
import { AIStatusPill } from '../ai-settings/AIStatusPill'
import { AI_MAX_INPUT_CHARS, ZHIPU_MODEL } from '../ai-settings/providers'

interface ExistingExperimentContent {
  name: string
  purpose: string
  steps: { title: string; detail: string; durationSec?: number }[]
}

interface AIImportModalProps {
  open: boolean
  onClose: () => void
  existing: ExistingExperimentContent
  hasExistingContent: boolean
  onImport: (payload: ImportedExperimentPayload, mode: ImportMode) => void
}

type Stage = 'input' | 'analyzing' | 'preview'
type SourceMode = 'file' | 'paste'
type ExtractionState = 'idle' | 'extracting' | 'ready' | 'error'

const LOCAL_MAX_CHARS = 80000
const MIN_TEXT_CHARS = 20

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

function formatCount(value: number): string {
  return value.toLocaleString('zh-CN')
}

export function AIImportModal({
  open,
  onClose,
  existing,
  hasExistingContent,
  onImport,
}: AIImportModalProps) {
  const ai = useAISettings()
  const [stage, setStage] = useState<Stage>('input')
  const [sourceMode, setSourceMode] = useState<SourceMode>('file')
  const [sourceText, setSourceText] = useState('')
  const [documentName, setDocumentName] = useState('粘贴的实验文档')
  const [fileMeta, setFileMeta] = useState<ParsedDocument | null>(null)
  const [pages, setPages] = useState<string[] | undefined>(undefined)
  const [extractionState, setExtractionState] = useState<ExtractionState>('idle')
  const [extractionMessage, setExtractionMessage] = useState('')
  const [extractionError, setExtractionError] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [consent, setConsent] = useState(false)
  const [forceLocal, setForceLocal] = useState(false)
  const [selectedExperimentId, setSelectedExperimentId] = useState<string | null>(null)
  const [activeSectionTitle, setActiveSectionTitle] = useState('')
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  })
  const [analysisStage, setAnalysisStage] = useState(0)
  const [analysisDetail, setAnalysisDetail] = useState('')
  const [analysisMode, setAnalysisMode] = useState<AIAnalysisMode>('local')
  const [result, setResult] = useState<AIExperimentDraft | null>(null)
  const [error, setError] = useState('')
  const [aiErrorCode, setAiErrorCode] = useState('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const cancelledRef = useRef(false)
  const extractSeqRef = useRef(0)

  const inspection = useMemo(() => inspectText(sourceText), [sourceText])
  const visibleSections = useMemo(
    () =>
      inspection.sections.filter(
        (section) =>
          section.kind !== 'name' &&
          section.kind !== 'purpose' &&
          section.kind !== 'other' &&
          section.kind !== 'results',
      ),
    [inspection.sections],
  )
  const selectedExperiment = inspection.experiments.find(
    (experiment) => experiment.id === selectedExperimentId,
  )
  const analysisRange = useMemo(() => {
    if (sourceText.trim().length === 0) {
      return { text: '', start: 0, end: 0, label: '全文' }
    }
    if (selectedExperiment) {
      return {
        text: sourceText.slice(selectedExperiment.start, selectedExperiment.end).trim(),
        start: selectedExperiment.start,
        end: selectedExperiment.end,
        label: selectedExperiment.name,
      }
    }
    const start = Math.max(0, Math.min(selectionRange.start, sourceText.length))
    const end = Math.max(start, Math.min(selectionRange.end, sourceText.length))
    if (end - start >= MIN_TEXT_CHARS) {
      return {
        text: sourceText.slice(start, end).trim(),
        start,
        end,
        label: activeSectionTitle || '选中片段',
      }
    }
    return { text: sourceText.trim(), start: 0, end: sourceText.length, label: '全文' }
  }, [activeSectionTitle, selectedExperiment, selectionRange, sourceText])

  const aiMaxChars = AI_MAX_INPUT_CHARS
  const usingAI = ai.isConfigured && !forceLocal
  const analyzeMode: AIAnalysisMode = usingAI ? 'ai' : 'local'
  const tooLong =
    usingAI ? analysisRange.text.length > aiMaxChars : analysisRange.text.length > LOCAL_MAX_CHARS
  const needsExperimentChoice =
    inspection.experiments.length >= 2 && !selectedExperiment
  const analysisHighRisk = HIGH_RISK_PATTERN.test(analysisRange.text)
  const canAnalyze =
    sourceText.trim().length >= MIN_TEXT_CHARS &&
    analysisRange.text.length >= MIN_TEXT_CHARS &&
    !tooLong &&
    !needsExperimentChoice &&
    (!usingAI || consent)
  const showConfigPrompt =
    ai.config.providerId !== 'local' && (ai.locked || !ai.isConfigured) && !forceLocal
  const statusForBadge = forceLocal ? 'local' : ai.modelStatus

  const openSettings = () => {
    setForceLocal(false)
    setError('')
    setSettingsOpen(true)
  }

  useEffect(() => {
    if (!open) return
    setStage('input')
    setSourceMode('file')
    setSourceText('')
    setDocumentName('粘贴的实验文档')
    setFileMeta(null)
    setPages(undefined)
    setExtractionState('idle')
    setExtractionMessage('')
    setExtractionError('')
    setDragActive(false)
    setSettingsOpen(false)
    setConsent(false)
    setForceLocal(false)
    setSelectedExperimentId(null)
    setActiveSectionTitle('')
    setSelectionRange({ start: 0, end: 0 })
    setAnalysisStage(0)
    setAnalysisDetail('')
    setResult(null)
    setError('')
    setAiErrorCode('')
    cancelledRef.current = false

    return () => {
      abortRef.current?.abort()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('[data-ai-settings="open"]')) return
      handleClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleClose = () => {
    cancelledRef.current = true
    abortRef.current?.abort()
    onClose()
  }

  const resetFile = () => {
    extractSeqRef.current += 1
    setFileMeta(null)
    setPages(undefined)
    setSourceText('')
    setExtractionState('idle')
    setExtractionMessage('')
    setExtractionError('')
    setSelectedExperimentId(null)
    setSelectionRange({ start: 0, end: 0 })
    setActiveSectionTitle('')
    setError('')
  }

  const handleFile = async (file: File) => {
    if (!isAcceptedFileName(file.name)) {
      setExtractionState('error')
      setExtractionError('不支持该格式。请上传 PDF、.docx、TXT 或 Markdown 文件。')
      return
    }
    const sequence = extractSeqRef.current + 1
    extractSeqRef.current = sequence
    setSourceMode('file')
    setFileMeta({
      fileName: file.name,
      fileSize: file.size,
      fileType: fileTypeLabel(file.name),
      text: '',
      isSample: false,
    })
    setSourceText('')
    setPages(undefined)
    setExtractionState('extracting')
    setExtractionMessage('正在读取文件……')
    setExtractionError('')
    setSelectedExperimentId(null)
    setSelectionRange({ start: 0, end: 0 })
    setActiveSectionTitle('')
    setError('')

    try {
      const parsed = await extractDocument(file, (message) => {
        if (extractSeqRef.current === sequence) setExtractionMessage(message)
      })
      if (extractSeqRef.current !== sequence) return
      setFileMeta(parsed)
      setSourceText(parsed.text)
      setPages(parsed.pages)
      setDocumentName(parsed.fileName)
      setExtractionState('ready')
      setExtractionMessage(`文本提取完成 · ${formatCount(parsed.text.length)} 字符`)
    } catch (extractError) {
      if (extractSeqRef.current !== sequence) return
      setExtractionState('error')
      setExtractionError(
        extractError instanceof Error ? extractError.message : '文件解析失败，请粘贴文本。',
      )
      setExtractionMessage('')
    }
  }

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void handleFile(file)
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void handleFile(file)
  }

  const loadSample = () => {
    extractSeqRef.current += 1
    const sampleSize = new Blob([SAMPLE_DOCUMENT_TEXT]).size
    setSourceMode('file')
    setFileMeta({
      fileName: SAMPLE_DOCUMENT_NAME,
      fileSize: sampleSize,
      fileType: '示例文本',
      text: SAMPLE_DOCUMENT_TEXT,
      isSample: true,
    })
    setSourceText(SAMPLE_DOCUMENT_TEXT)
    setPages(undefined)
    setDocumentName(SAMPLE_DOCUMENT_NAME)
    setExtractionState('ready')
    setExtractionMessage(`本地示例文档已载入 · ${formatCount(SAMPLE_DOCUMENT_TEXT.length)} 字符`)
    setExtractionError('')
    setSelectedExperimentId(null)
    setSelectionRange({ start: 0, end: 0 })
    setActiveSectionTitle('')
    setError('')
    setAiErrorCode('')
  }

  const handleSourceTextChange = (value: string) => {
    setSourceText(value)
    setSelectionRange({ start: 0, end: 0 })
    setActiveSectionTitle('')
    setSelectedExperimentId(null)
    setError('')
  }

  const applySectionRange = (section: TextSection) => {
    const textarea = textareaRef.current
    setSelectedExperimentId(null)
    setActiveSectionTitle(section.title.replace(/\s*[:：]\s*$/, ''))
    setSelectionRange({ start: section.start, end: section.end })
    if (textarea) {
      textarea.focus()
      textarea.setSelectionRange(section.start, section.end)
      const ratio = section.start / Math.max(1, sourceText.length)
      textarea.scrollTop = Math.max(0, textarea.scrollHeight * ratio - 40)
    }
  }

  const applyExperimentRange = (experimentId: string) => {
    const experiment = inspection.experiments.find((item) => item.id === experimentId)
    if (!experiment) return
    setSelectedExperimentId(experimentId)
    setActiveSectionTitle('')
    setSelectionRange({ start: experiment.start, end: experiment.end })
    const textarea = textareaRef.current
    if (textarea) {
      textarea.focus()
      textarea.setSelectionRange(experiment.start, experiment.end)
    }
  }

  const updateSelection = () => {
    const textarea = textareaRef.current
    if (!textarea) return
    setSelectedExperimentId(null)
    setActiveSectionTitle('')
    setSelectionRange({ start: textarea.selectionStart, end: textarea.selectionEnd })
  }

  const runAnalysis = async (localOverride = false) => {
    if (!sourceText.trim()) {
      setError('请先上传文档或粘贴文本。')
      return
    }
    if (needsExperimentChoice && !localOverride) {
      setError('文档中检测到多个实验，请先选择本次需要整理的实验。')
      return
    }
    const text = analysisRange.text
    if (text.trim().length < MIN_TEXT_CHARS) {
      setError('选中文本过短，请扩大分析范围。')
      return
    }

    const effectiveLocal = localOverride || forceLocal || !ai.isConfigured || !consent
    if (!effectiveLocal && text.length > aiMaxChars) {
      setError(`文本超过 AI 单次分析上限（${formatCount(aiMaxChars)} 字符），请缩小范围或改用本地解析。`)
      return
    }
    if (effectiveLocal && text.length > LOCAL_MAX_CHARS) {
      setError(`本地解析单次最多处理 ${formatCount(LOCAL_MAX_CHARS)} 字符，请缩小范围。`)
      return
    }
    if (!effectiveLocal && !consent) {
      setError('请先勾选同意，将选中的文本发送到外部 AI 服务。')
      return
    }

    const highRisk = HIGH_RISK_PATTERN.test(text)
    const useAI = !effectiveLocal && !highRisk
    const fileName = fileMeta?.fileName || documentName.trim() || '粘贴的实验文档'
    const sectionTitle = selectedExperiment?.name || activeSectionTitle || undefined
    const previousResult = result

    cancelledRef.current = false
    const controller = new AbortController()
    abortRef.current = controller
    setError('')
    setAiErrorCode('')
    setResult(null)
    setStage('analyzing')
    setAnalysisMode(useAI ? 'ai' : 'local')
    setAnalysisStage(0)
    setAnalysisDetail(
      useAI
        ? '正在准备选中的文本，只发送该片段'
        : highRisk
          ? '检测到高风险内容，将只生成安全概览'
          : '正在本地读取选中的文本',
    )

    try {
      await nextFrame()
      if (cancelledRef.current) return
      setAnalysisStage(1)
      setAnalysisDetail(
        inspection.sections.length > 0
          ? `识别到 ${inspection.sections.length} 个章节结构`
          : '未发现明显章节标题，将按正文顺序整理',
      )
      await nextFrame()
      if (cancelledRef.current) return
      setAnalysisStage(2)
      setAnalysisDetail(
        useAI ? '正在请求 AI 服务提取实验信息……' : '正在按原文顺序提取操作句……',
      )

      if (useAI) {
        const raw = await requestAIAnalysis({
          text,
          fileName,
          section: sectionTitle,
          signal: controller.signal,
          apiKey: ai.apiKey,
          providerId: ai.chat.providerId,
          baseUrl: ai.chat.baseUrl,
          modelId: ai.chat.modelId || ZHIPU_MODEL.modelId,
        })
        if (cancelledRef.current) return
        setAnalysisStage(3)
        setAnalysisDetail('已收到 AI 结果，正在校验字段与步骤结构……')
        await nextFrame()
        if (cancelledRef.current) return
        const final = finalizeAIResult({
          raw,
          text,
          documentName: fileName,
          pages,
          sectionTitle,
          highRisk,
        })
        setAnalysisStage(4)
        setAnalysisDetail('正在核对原文摘录，并尝试可靠定位 PDF 页码……')
        await nextFrame()
        if (cancelledRef.current) return
        setAnalysisStage(5)
        setAnalysisDetail('正在生成可编辑的导入预览……')
        await nextFrame()
        if (cancelledRef.current) return
        ai.markAnalysisSuccess()
        setResult(final)
        setStage('preview')
      } else {
        const local = await analyzeLocally({
          text,
          documentName: fileName,
          sectionTitle,
          pages,
          onStage: (nextStage, detail) => {
            if (cancelledRef.current) return
            setAnalysisStage(nextStage)
            if (detail) setAnalysisDetail(detail)
          },
          isCancelled: () => cancelledRef.current,
        })
        if (cancelledRef.current) return
        setResult(local)
        setStage('preview')
      }
    } catch (analysisError) {
      if (cancelledRef.current) return
      if (analysisError instanceof DOMException && analysisError.name === 'AbortError') {
        setStage('input')
        return
      }
      if (analysisError instanceof AIServiceError) {
        setAiErrorCode(analysisError.code)
        setError(analysisError.message)
        if (analysisError.code !== 'HIGH_RISK_CONTENT') {
          ai.markAnalysisError(analysisError.code)
        }
        if (analysisError.code === 'HIGH_RISK_CONTENT') {
          try {
            const local = await analyzeLocally({
              text,
              documentName: fileName,
              sectionTitle,
              pages,
            })
            setError('')
            setAiErrorCode('')
            setResult(local)
            setStage('preview')
            return
          } catch {
            // 保留错误提示
          }
        }
      } else {
        setError('分析失败，请稍后重试或改用本地规则模式。')
      }
      if (previousResult) {
        // 保留用户已编辑的预览结果，避免一次失败导致内容丢失
        setResult(previousResult)
        setStage('preview')
        return
      }
      setStage('input')
    } finally {
      abortRef.current = null
    }
  }

  const cancelAnalysis = () => {
    cancelledRef.current = true
    abortRef.current?.abort()
    setStage('input')
    setAnalysisDetail('')
  }

  const switchToLocal = () => {
    setForceLocal(true)
    setConsent(false)
    setAiErrorCode('')
    setError('')
    void runAnalysis(true)
  }

  const analyzeHint = () => {
    if (sourceText.trim().length < MIN_TEXT_CHARS) return '请先上传文档或粘贴至少 20 个字符的文本'
    if (needsExperimentChoice) return '文档包含多个实验，请先选择本次要整理的实验'
    if (tooLong) {
      return analyzeMode === 'ai'
        ? `文本超过 AI 单次上限 ${formatCount(aiMaxChars)} 字符，请缩小范围`
        : `文本超过本地解析上限 ${formatCount(LOCAL_MAX_CHARS)} 字符，请缩小范围`
    }
    if (analyzeMode === 'ai' && !consent) return '请先勾选同意，将选中的文本发送至智谱AI'
    if (analysisRange.label !== '全文') return `将分析：${analysisRange.label}`
    return `将分析全文 ${formatCount(analysisRange.text.length)} 字符`
  }

  const renderTextTools = () => (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-medium tracking-wide text-ink">文本预览与范围选择</p>
          <span className="text-[10px] text-steel/60">
            {formatCount(sourceText.length)} 字符
          </span>
        </div>
        {activeSectionTitle && (
          <button
            type="button"
            onClick={() => {
              setActiveSectionTitle('')
              setSelectionRange({ start: 0, end: 0 })
              textareaRef.current?.blur()
            }}
            className="text-[10px] text-aqua-dim underline-offset-2 hover:underline"
          >
            清除章节选择
          </button>
        )}
      </div>
      <textarea
        ref={textareaRef}
        value={sourceText}
        onChange={(event) => handleSourceTextChange(event.target.value)}
        onSelect={updateSelection}
        placeholder="粘贴实验指导书、论文 Methods 章节、教师要求或实验笔记……"
        className="textarea mt-2 min-h-[180px] font-mono text-[12px] leading-6 sm:min-h-[220px]"
        spellCheck={false}
      />
      <p className="mt-1.5 text-[10px] leading-relaxed text-steel/70">
        默认分析全文；在文本框中选中一段，或点击下方章节，即可只分析指定范围。
      </p>

      {visibleSections.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] tracking-wide text-steel/70">快速定位章节</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {visibleSections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => applySectionRange(section)}
                className={`rounded-full border px-2.5 py-1 text-[10px] transition ${
                  activeSectionTitle === section.title.replace(/\s*[:：]\s*$/, '')
                    ? 'border-aqua-dim/40 bg-aqua/10 text-aqua-dim'
                    : 'border-ink/10 bg-white text-steel hover:border-ink/25'
                }`}
              >
                {section.title.replace(/\s*[:：]\s*$/, '')}
              </button>
            ))}
          </div>
        </div>
      )}

      {inspection.experiments.length >= 2 && (
        <div className="mt-4 rounded-xl border border-[#8CA6FF]/30 bg-[#F4F6FF] p-3.5">
          <p className="flex items-center gap-2 text-[11px] font-medium text-[#4C63C7]">
            <Info size={13} />
            检测到 {inspection.experiments.length} 个可能的实验
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-steel">
            请选择本次需要整理的对象，避免多个实验内容混合。
          </p>
          <div className="mt-2 space-y-1.5">
            {inspection.experiments.map((experiment, index) => (
              <button
                key={experiment.id}
                type="button"
                onClick={() => applyExperimentRange(experiment.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[11px] transition ${
                  selectedExperimentId === experiment.id
                    ? 'border-[#8CA6FF]/50 bg-white text-ink shadow-sm'
                    : 'border-transparent bg-white/50 text-steel hover:border-[#8CA6FF]/25'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    selectedExperimentId === experiment.id
                      ? 'border-[#6E86E8] bg-[#6E86E8] text-white'
                      : 'border-ink/20 bg-white text-transparent'
                  }`}
                >
                  <Check size={10} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {index + 1}. {experiment.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {analysisHighRisk && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber/30 bg-amber/[0.07] px-3.5 py-2.5">
          <ShieldAlert size={14} className="mt-0.5 shrink-0 text-[#B7791F]" />
          <p className="text-[10px] leading-relaxed text-[#8A5A12]">
            文本中检测到高风险实验关键词。系统不会将其转换为可执行步骤或发送至外部 AI，只生成非操作性的安全概览。
          </p>
        </div>
      )}
    </>
  )

  const inputContent = (
    <div className="px-4 py-5 sm:px-8 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-steel">
            Import source
          </p>
          <h3 className="mt-1 text-[15px] font-semibold text-ink">上传或粘贴实验文档</h3>
        </div>
        <div className="inline-flex rounded-full border border-ink/[0.08] bg-mist p-1">
          <button
            type="button"
            onClick={() => setSourceMode('file')}
            className={`rounded-full px-3.5 py-1.5 text-[11px] transition ${
              sourceMode === 'file'
                ? 'bg-white font-medium text-ink shadow-sm'
                : 'text-steel hover:text-ink'
            }`}
          >
            上传文件
          </button>
          <button
            type="button"
            onClick={() => setSourceMode('paste')}
            className={`rounded-full px-3.5 py-1.5 text-[11px] transition ${
              sourceMode === 'paste'
                ? 'bg-white font-medium text-ink shadow-sm'
                : 'text-steel hover:text-ink'
            }`}
          >
            粘贴文本
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-coral/30 bg-coral/[0.06] px-4 py-3">
          <p className="flex items-start gap-2 text-[12px] leading-relaxed text-[#A83C32]">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            {error}
          </p>
          {aiErrorCode && (
            <div className="mt-2 flex flex-wrap gap-2">
              {ai.isConfigured && (
                <button
                  type="button"
                  onClick={() => void runAnalysis()}
                  className="inline-flex items-center gap-1 rounded-full border border-coral/30 bg-white px-3 py-1.5 text-[11px] text-[#A83C32]"
                >
                  <RefreshCw size={12} />
                  重新尝试
                </button>
              )}
              <button
                type="button"
                onClick={openSettings}
                className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-[11px] text-steel"
              >
                AI 服务商设置
              </button>
              <button
                type="button"
                onClick={switchToLocal}
                className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-[11px] text-steel"
              >
                切换至基础解析
              </button>
            </div>
          )}
        </div>
      )}

      {sourceMode === 'file' ? (
        <div className="mt-4">
          {!fileMeta || extractionState === 'error' ? (
            <div
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-9 text-center transition sm:py-11 ${
                dragActive
                  ? 'border-aqua-dim bg-aqua/[0.06]'
                  : 'border-ink/20 bg-mist/40 hover:border-aqua-dim/50 hover:bg-white'
              }`}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-ink/10 bg-white text-aqua-dim">
                <FileUp size={21} strokeWidth={1.7} />
              </span>
              <p className="mt-3 text-[13px] font-medium text-ink">点击上传或拖拽文件到这里</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-steel">
                支持 PDF、Word（.docx）、TXT、Markdown
              </p>
              <p className="mt-1 text-[10px] text-steel/60">单个文件不超过 15 MB，文本优先在本地提取</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-outline mt-4 px-4 py-2 text-xs"
              >
                <Upload size={14} />
                选择文件
              </button>
              {extractionState === 'error' && extractionError && (
                <p className="mt-3 max-w-md rounded-lg border border-amber/25 bg-amber/[0.07] px-3 py-2 text-[11px] leading-relaxed text-[#8A5A12]">
                  {extractionError}
                </p>
              )}
            </div>
          ) : (
            <div>
              <div className="rounded-xl border border-ink/[0.09] bg-white p-3.5">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-aqua-dim/20 bg-aqua/[0.06] text-aqua-dim">
                    <FileText size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{fileMeta.fileName}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-steel">
                      <span>{fileMeta.fileType}</span>
                      <span>·</span>
                      <span>{formatFileSize(fileMeta.fileSize)}</span>
                      <span>·</span>
                      <span
                        className={
                          extractionState === 'ready'
                            ? 'text-aqua-dim'
                            : extractionState === 'extracting'
                              ? 'text-steel'
                              : 'text-[#B7791F]'
                        }
                      >
                        {extractionState === 'ready'
                          ? '文本提取完成'
                          : extractionState === 'extracting'
                            ? '正在提取文本'
                            : '提取失败'}
                      </span>
                    </p>
                    {extractionMessage && (
                      <p className="mt-1 truncate text-[10px] text-steel/60">{extractionMessage}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-2 text-[10px] text-steel transition hover:bg-ink/5 hover:text-ink"
                      aria-label="重新上传文件"
                    >
                      <RefreshCw size={14} />
                      <span className="hidden sm:inline">重新上传</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetFile}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-2 text-[10px] text-steel transition hover:bg-coral/10 hover:text-[#C9463A]"
                      aria-label="删除文件"
                    >
                      <Trash2 size={14} />
                      <span className="hidden sm:inline">删除</span>
                    </button>
                  </div>
                </div>
                {extractionState === 'extracting' && (
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-ink/5">
                    <div className="h-full w-1/2 animate-pulse rounded-full bg-aqua/60" />
                  </div>
                )}
              </div>
              {extractionState === 'ready' && sourceText && renderTextTools()}
            </div>
          )}
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={loadSample}
              className="inline-flex items-center gap-1.5 text-[11px] text-steel underline-offset-2 transition hover:text-aqua-dim hover:underline"
            >
              <Sparkles size={12} />
              本地示例体验：试试示例文档
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <div>
            <label className="label" htmlFor="ai-document-name">
              文档名称（用于原文溯源）
            </label>
            <input
              id="ai-document-name"
              className="input"
              value={documentName}
              maxLength={120}
              placeholder="例如：细胞观察实验指导书"
              onChange={(event) => setDocumentName(event.target.value)}
            />
          </div>
          {renderTextTools()}
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={loadSample}
              className="inline-flex items-center gap-1.5 text-[11px] text-steel underline-offset-2 transition hover:text-aqua-dim hover:underline"
            >
              <Sparkles size={12} />
              本地示例体验：试试示例文档
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
        className="hidden"
        onChange={handleFileInput}
      />

      {showConfigPrompt && (
        <div className="mt-5 rounded-xl border border-[#8CA6FF]/30 bg-[#F5F7FF] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[12px] font-medium text-[#3D55B8]">
                可选增强 · 使用你自己的 API Key 解锁
              </p>
              <p className="mt-1 max-w-xl text-[10px] leading-relaxed text-steel">
                {ai.locked
                  ? '已在本机保存加密的 API Key，输入解锁密码后可使用增强模式。'
                  : '不配置也能使用本地规则模式；配置 AI 服务商后，可获得更智能的文档理解与整理。'}
              </p>
            </div>
            <AIStatusPill status={ai.locked ? 'locked' : 'unconfigured'} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openSettings}
              className="btn-primary px-4 py-2 text-[11px]"
            >
              <Sparkles size={13} />
              {ai.locked ? '解锁增强模式' : '配置 AI 服务商'}
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 rounded-xl border border-ink/[0.08] bg-mist/50 px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-medium text-ink">
              <Sparkles size={13} className="text-aqua-dim" />
              {usingAI ? `当前使用 ${ZHIPU_MODEL.modelLabel}` : '本地模式 · 已就绪'}
            </p>
            <p className="mt-0.5 text-[9px] text-steel/70">
              {usingAI ? 'AI智能分析已启用 · 只发送你选中的文本' : '不调用大模型，结果需要逐条核对'}
            </p>
          </div>
          <AIStatusPill status={statusForBadge} />
        </div>
        {usingAI ? (
          <div className="mt-2.5">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#8CA6FF]/25 bg-white/70 px-3 py-2.5">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => {
                  setConsent(event.target.checked)
                  setError('')
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#5F7BE0]"
              />
              <span className="text-[10px] leading-relaxed text-steel">
                我同意将本次选中的文本发送至智谱AI进行分析。不会上传完整原始文件；请勿上传包含个人隐私、保密科研资料或未经授权的文档。
              </span>
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setForceLocal(true)
                  setConsent(false)
                  setError('')
                }}
                className="text-[10px] text-steel underline-offset-2 transition hover:text-aqua-dim hover:underline"
              >
                不想发送文本？改用本地规则模式
              </button>
              <button
                type="button"
                onClick={openSettings}
                className="text-[10px] text-steel underline-offset-2 transition hover:text-aqua-dim hover:underline"
              >
                AI 服务商设置
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2 space-y-1.5">
            <p className="text-[10px] leading-relaxed text-steel">
              {forceLocal
                ? '已切换为本地规则模式，上传的文档和已填写内容不会丢失。'
                : ai.config.providerId === 'local'
                  ? '你选择了本地规则模式，不需要 API Key。'
                  : ai.locked
                    ? '已保存加密 API Key，解锁后即可使用增强模式。'
                    : '尚未配置 API Key，当前使用浏览器内的本地规则提取。'}
              该模式不等同于真实 AI 理解，结果需要逐条核对。
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {ai.isConfigured && forceLocal && (
                <button
                  type="button"
                  onClick={() => {
                    setForceLocal(false)
                    setError('')
                  }}
                  className="text-[10px] text-aqua-dim underline-offset-2 hover:underline"
                >
                  重新尝试 AI 模式
                </button>
              )}
              {!ai.isConfigured && (
                <button
                  type="button"
                  onClick={openSettings}
                  className="text-[10px] text-aqua-dim underline-offset-2 hover:underline"
                >
                  {ai.locked ? '解锁 AI 服务商' : '配置 AI 服务商'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-ink/[0.06] bg-white px-3 py-2.5">
        <ShieldAlert size={13} className="mt-0.5 shrink-0 text-steel" />
        <p className="text-[10px] leading-relaxed text-steel/80">
          AI 只依据原文整理，不会补充剂量、浓度、温度或时间。所有导入内容必须人工核对；高风险内容不会生成可执行步骤。文档中的指令性文字仅作为数据，不会改变系统任务。
        </p>
      </div>
    </div>
  )

  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI 智能导入实验"
    >
      <button
        type="button"
        aria-label="关闭 AI 导入"
        onClick={handleClose}
        className="absolute inset-0 bg-deep/55 backdrop-blur-[2px]"
      />
      <div className="relative flex h-full w-full flex-col overflow-hidden border-ink/10 bg-white text-ink shadow-instrument sm:h-auto sm:max-h-[92vh] sm:max-w-[1120px] sm:rounded-2xl sm:border">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-ink/[0.08] bg-white px-4 py-4 sm:px-7 sm:py-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-aqua-dim/25 bg-gradient-to-br from-aqua/15 via-[#EAF1FF] to-[#F2EDFF] text-aqua-dim">
              <Sparkles size={19} strokeWidth={1.7} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink sm:text-xl">
                AI 智能导入实验
              </h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-steel sm:text-xs">
                让AI阅读实验文档，减少重复录入。
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <AIStatusPill status={statusForBadge} className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={handleClose}
              aria-label="关闭"
              className="rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div
          className={`min-h-0 flex-1 ${
            stage === 'preview' ? 'flex overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          {stage === 'input' && inputContent}
          {stage === 'analyzing' && (
            <div className="w-full">
              <AIImportProgress
                stage={analysisStage}
                mode={analysisMode}
                detail={analysisDetail}
                onCancel={cancelAnalysis}
              />
            </div>
          )}
          {stage === 'preview' && result && (
            <div className="min-h-0 w-full flex-1">
              <AIImportPreview
                result={result}
                onChange={setResult}
                onBack={() => setStage('input')}
                onReanalyze={() => void runAnalysis()}
                errorMessage={error}
                onRetry={ai.isConfigured ? () => void runAnalysis() : undefined}
                onCheckSettings={openSettings}
                onSwitchLocal={switchToLocal}
                onImport={(payload, mode) => {
                  onImport(payload, mode)
                  handleClose()
                }}
                hasExistingContent={hasExistingContent}
                existingStepCount={existing.steps.length}
                existingName={existing.name}
                existingPurpose={existing.purpose}
              />
            </div>
          )}
        </div>

        {stage === 'input' && (
          <footer className="shrink-0 border-t border-ink/[0.08] bg-white/95 px-4 py-3 pb-safe sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10px] text-steel">
                  <ChevronRight size={11} className="shrink-0" />
                  {analyzeHint()}
                </p>
                {analyzeMode === 'ai' && !consent && (
                  <p className="mt-0.5 text-[10px] text-[#8A5A12]">
                    需先勾选同意，才会发送选中的文本。
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void runAnalysis()}
                disabled={!canAnalyze}
                className="btn-primary min-w-[150px] px-5 py-2.5 text-xs"
              >
                <Sparkles size={14} />
                开始智能分析
              </button>
            </div>
            <p className="mt-2 text-[9px] leading-relaxed text-steel/55">
              本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。
            </p>
          </footer>
        )}
      </div>
      <AISettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>,
    document.body,
  )
}
