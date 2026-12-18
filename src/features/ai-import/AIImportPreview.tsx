import { useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckSquare,
  ChevronLeft,
  Clock3,
  FileSearch,
  FileText,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import type {
  AIExperimentDraft,
  AIStepDraft,
  ImportMode,
  ImportedExperimentPayload,
} from './types'
import { splitHighlight } from './localAnalyzer'
import { formatSeconds } from '../../lib/time'

interface StepDraftForm {
  title: string
  detail: string
  duration: string
  cautions: string
}

interface AIImportPreviewProps {
  result: AIExperimentDraft
  onChange: (result: AIExperimentDraft) => void
  onBack: () => void
  onReanalyze: () => void
  errorMessage?: string
  onRetry?: () => void
  onCheckSettings?: () => void
  onSwitchLocal?: () => void
  onImport: (payload: ImportedExperimentPayload, mode: ImportMode) => void
  hasExistingContent: boolean
  existingStepCount: number
  existingName: string
  existingPurpose: string
}

export function AIImportPreview({
  result,
  onChange,
  onBack,
  onReanalyze,
  errorMessage,
  onRetry,
  onCheckSettings,
  onSwitchLocal,
  onImport,
  hasExistingContent,
  existingStepCount,
  existingName,
  existingPurpose,
}: AIImportPreviewProps) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<StepDraftForm>({
    title: '',
    detail: '',
    duration: '',
    cautions: '',
  })
  const [activeExcerpt, setActiveExcerpt] = useState<string | undefined>(
    result.steps.find((step) => step.source?.excerpt)?.source?.excerpt,
  )
  const [showSource, setShowSource] = useState(true)
  const [conflictOpen, setConflictOpen] = useState(false)
  const [error, setError] = useState('')

  const selectedSteps = result.steps.filter((step) => step.selected)
  const timedCount = result.steps.filter((step) => step.durationSec).length
  const reviewCount = result.steps.filter((step) => step.needsReview).length
  const activeSource = useMemo(
    () => result.steps.find((step) => step.source?.excerpt === activeExcerpt)?.source,
    [activeExcerpt, result.steps],
  )

  const updateStep = (id: string, patch: Partial<AIStepDraft>) => {
    onChange({
      ...result,
      steps: result.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)),
    })
  }

  const startEdit = (step: AIStepDraft) => {
    setEditingId(step.id)
    setForm({
      title: step.title,
      detail: step.detail,
      duration: step.durationSec ? String(step.durationSec) : '',
      cautions: step.cautions,
    })
  }

  const saveEdit = (step: AIStepDraft) => {
    const duration = form.duration.trim()
    if (!form.title.trim()) {
      setError('步骤标题不能为空。')
      return
    }
    if (duration) {
      const parsed = Number(duration)
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 3600) {
        setError('计时时长需为 1–3600 之间的整数秒。')
        return
      }
    }
    updateStep(step.id, {
      title: form.title.trim(),
      detail: form.detail.trim(),
      cautions: form.cautions.trim(),
      durationSec: duration ? Number(duration) : undefined,
    })
    setError('')
    setEditingId(null)
  }

  const toggleAll = (selected: boolean) => {
    onChange({ ...result, steps: result.steps.map((step) => ({ ...step, selected })) })
  }

  const markReviewed = (step: AIStepDraft) => {
    updateStep(step.id, { needsReview: false, reviewReasons: [] })
  }

  const showStepSource = (step: AIStepDraft) => {
    if (!step.source?.excerpt) return
    setActiveExcerpt(step.source.excerpt)
    setShowSource(true)
  }

  const requestImport = () => {
    if (!result.name.trim()) {
      setError('请填写实验名称后再导入。')
      return
    }
    if (selectedSteps.length === 0) {
      setError('请至少勾选一个要导入的步骤。')
      return
    }
    if (selectedSteps.some((step) => !step.title.trim())) {
      setError('存在标题为空的步骤，请编辑或取消勾选。')
      return
    }
    setError('')
    if (hasExistingContent) {
      setConflictOpen(true)
      return
    }
    applyImport('append')
  }

  const applyImport = (mode: ImportMode) => {
    onImport(
      {
        name: result.name.trim(),
        purpose: result.purpose.trim(),
        steps: selectedSteps.map((step) => ({
          title: step.title.trim(),
          detail: step.detail.trim(),
          durationSec: step.durationSec,
          cautions: step.cautions.trim() || undefined,
        })),
      },
      mode,
    )
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="border-b border-ink/[0.07] bg-white px-4 py-5 sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em] text-aqua-dim">
              <Sparkles size={12} />
              Extraction preview
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              AI 整理结果
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-steel">
              请逐条核对后再导入。只有勾选的步骤会进入实验流程。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] ${
                result.mode === 'ai'
                  ? 'border-[#8CA6FF]/30 bg-[#EEF2FF] text-[#4C63C7]'
                  : 'border-ink/10 bg-mist text-steel'
              }`}
            >
              {result.mode === 'ai' ? 'AI 模型整理' : '本地基础解析模式'}
            </span>
            <button
              type="button"
              onClick={() => setShowSource((value) => !value)}
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] transition lg:inline-flex ${
                showSource
                  ? 'border-aqua-dim/30 bg-aqua/10 text-aqua-dim'
                  : 'border-ink/10 bg-white text-steel hover:border-ink/25'
              }`}
            >
              <BookOpen size={13} />
              原文对照
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: '已识别步骤', value: result.steps.length },
            { label: '包含计时任务', value: timedCount },
            { label: '待确认内容', value: reviewCount },
          ].map((item) => (
            <div
              key={item.label}
              className={`rounded-xl border px-3 py-3 ${
                item.label === '待确认内容' && reviewCount > 0
                  ? 'border-amber/30 bg-amber/[0.06]'
                  : 'border-ink/[0.08] bg-mist/60'
              }`}
            >
              <p className="font-mono text-xl font-medium tabular-nums text-ink">{item.value}</p>
              <p className="mt-1 text-[10px] leading-tight text-steel">{item.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-mist/50 px-4 py-5 sm:px-7 sm:py-6">
        {errorMessage && (
          <div className="mb-5 rounded-xl border border-coral/30 bg-coral/[0.06] px-4 py-3.5">
            <p className="flex items-start gap-2 text-[12px] font-medium leading-relaxed text-[#A83C32]">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              {errorMessage}
            </p>
            <p className="mt-1.5 pl-7 text-[10px] leading-relaxed text-[#A83C32]/75">
              已保留你的原始文档和当前编辑结果，不会因为一次调用失败而丢失。
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2 pl-7">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 rounded-full border border-coral/30 bg-white px-3 py-1.5 text-[10px] text-[#A83C32]"
                >
                  <RefreshCw size={11} />
                  重新尝试
                </button>
              )}
              {onCheckSettings && (
                <button
                  type="button"
                  onClick={onCheckSettings}
                  className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-[10px] text-steel"
                >
                  检查 AI 设置
                </button>
              )}
              {onSwitchLocal && (
                <button
                  type="button"
                  onClick={onSwitchLocal}
                  className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-[10px] text-steel"
                >
                  切换至基础解析
                </button>
              )}
            </div>
          </div>
        )}

        {result.warnings.length > 0 && (
          <div className="mb-5 rounded-xl border border-amber/30 bg-amber/[0.07] px-4 py-3">
            <p className="flex items-center gap-2 text-[12px] font-medium text-[#8A5A12]">
              <TriangleAlert size={14} />
              需要留意
            </p>
            <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-[#8A5A12]/85">
              {result.warnings.map((warning, index) => (
                <li key={`${warning}-${index}`} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current" />
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        )}

        {result.blocked ? (
          <div className="rounded-xl border border-coral/30 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-coral/25 bg-coral/[0.08] text-[#C9463A]">
                <ShieldAlert size={18} />
              </span>
              <div>
                <h3 className="text-[15px] font-semibold text-ink">高风险内容，未生成操作流程</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-steel">
                  系统只提供非操作性的文献概览与安全核对提示，不自动转换为可执行步骤、计时任务或语音指导。
                </p>
              </div>
            </div>

            {result.safetyNotes.length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-medium tracking-wide text-steel">文档中的安全信息</p>
                <ul className="mt-2 space-y-2">
                  {result.safetyNotes.map((note, index) => (
                    <li
                      key={`${note}-${index}`}
                      className="rounded-lg border border-amber/20 bg-amber/[0.05] px-3 py-2 text-[12px] leading-relaxed text-[#7A4E0E]"
                    >
                      {note}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.overviewSections && result.overviewSections.length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-medium tracking-wide text-steel">可定位章节</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.overviewSections.map((section) => (
                    <span key={section} className="chip bg-white">
                      {section}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-4 border-t border-ink/[0.07] pt-3 text-[11px] leading-relaxed text-steel">
              如确需开展相关工作，请以实验室正式规程、风险评估和指导教师要求为准。
            </p>
          </div>
        ) : (
          <div
            className={`grid gap-5 ${
              showSource ? 'lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]' : ''
            }`}
          >
            {showSource && (
              <aside className="hidden lg:block">
                <div className="sticky top-0 overflow-hidden rounded-xl border border-ink/[0.09] bg-white">
                  <div className="border-b border-ink/[0.07] px-4 py-3">
                    <p className="flex items-center gap-2 text-[11px] font-medium tracking-wide text-ink">
                      <FileText size={13} className="text-aqua-dim" />
                      原文依据
                    </p>
                    <p className="mt-1 truncate text-[10px] text-steel">{result.documentName}</p>
                    {activeSource && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-steel/70">
                        {activeSource.section && <span>{activeSource.section}</span>}
                        {activeSource.page && (
                          <span className="font-mono">第 {activeSource.page} 页</span>
                        )}
                      </p>
                    )}
                  </div>
                  {activeSource?.excerpt && (
                    <div className="border-b border-aqua/15 bg-aqua/[0.05] px-4 py-3">
                      <p className="text-[10px] tracking-wide text-aqua-dim">对应原文摘录</p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-ink/80">
                        {activeSource.excerpt}
                      </p>
                    </div>
                  )}
                  <div className="max-h-[52vh] overflow-y-auto px-4 py-3">
                    <p className="whitespace-pre-wrap break-words text-[11px] leading-6 text-steel">
                      {splitHighlight(result.sourceText, activeExcerpt).map((part, index) =>
                        part.match ? (
                          <mark
                            key={index}
                            className="rounded bg-amber/25 px-0.5 text-ink"
                          >
                            {part.text}
                          </mark>
                        ) : (
                          <span key={index}>{part.text}</span>
                        ),
                      )}
                    </p>
                  </div>
                </div>
              </aside>
            )}

            <div className="min-w-0">
              <div className="rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] tracking-[0.2em] text-steel">01</span>
                  <h3 className="text-[13px] font-semibold text-ink">实验基本信息</h3>
                </div>
                <div className="mt-4 grid gap-4">
                  <div>
                    <label className="label" htmlFor="ai-result-name">
                      实验名称 <span className="text-coral">*</span>
                    </label>
                    <input
                      id="ai-result-name"
                      className="input"
                      value={result.name}
                      maxLength={60}
                      placeholder="请填写实验名称"
                      onChange={(event) => onChange({ ...result, name: event.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="ai-result-purpose">
                      实验目的
                    </label>
                    <textarea
                      id="ai-result-purpose"
                      className="textarea min-h-[80px]"
                      value={result.purpose}
                      maxLength={300}
                      placeholder="未识别到实验目的时可留空"
                      onChange={(event) => onChange({ ...result, purpose: event.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] tracking-[0.2em] text-steel">02</span>
                  <h3 className="text-[13px] font-semibold text-ink">实验步骤预览</h3>
                  <span className="text-[11px] text-steel">已选 {selectedSteps.length} 个</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleAll(true)}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink"
                  >
                    <CheckSquare size={12} />
                    全选
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAll(false)}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink"
                  >
                    <Square size={12} />
                    取消全选
                  </button>
                </div>
              </div>

              {error && (
                <p className="mt-2 rounded-lg border border-coral/30 bg-coral/[0.06] px-3 py-2 text-[11px] text-[#A83C32]">
                  {error}
                </p>
              )}

              <div className="mt-3 space-y-3">
                {result.steps.map((step, index) => {
                  const isEditing = editingId === step.id
                  const sourceOpen = activeExcerpt === step.source?.excerpt
                  return (
                    <article
                      key={step.id}
                      className={`rounded-xl border bg-white p-4 transition-colors sm:p-5 ${
                        step.needsReview ? 'border-amber/40' : 'border-ink/[0.08]'
                      } ${step.selected ? '' : 'opacity-55'}`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          aria-label={step.selected ? '取消导入此步骤' : '选择导入此步骤'}
                          onClick={() => updateStep(step.id, { selected: !step.selected })}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                            step.selected
                              ? 'border-aqua-dim bg-aqua-dim text-white'
                              : 'border-ink/20 bg-white text-transparent hover:border-aqua-dim'
                          }`}
                        >
                          <Check size={12} strokeWidth={3} />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] text-steel">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            {step.needsReview && (
                              <span className="rounded-full bg-amber/15 px-2 py-0.5 text-[10px] text-[#8A5A12]">
                                待确认
                              </span>
                            )}
                            {step.durationSec ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-aqua/10 px-2 py-0.5 text-[10px] text-aqua-dim">
                                <Clock3 size={10} />
                                计时 {formatSeconds(step.durationSec)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-steel/60">未设置计时</span>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="mt-3 space-y-3">
                              <div>
                                <label className="label" htmlFor={`ai-edit-title-${step.id}`}>
                                  步骤标题
                                </label>
                                <input
                                  id={`ai-edit-title-${step.id}`}
                                  className="input"
                                  value={form.title}
                                  maxLength={80}
                                  onChange={(event) =>
                                    setForm({ ...form, title: event.target.value })
                                  }
                                />
                              </div>
                              <div>
                                <label className="label" htmlFor={`ai-edit-detail-${step.id}`}>
                                  操作说明
                                </label>
                                <textarea
                                  id={`ai-edit-detail-${step.id}`}
                                  className="textarea min-h-[80px]"
                                  value={form.detail}
                                  maxLength={800}
                                  onChange={(event) =>
                                    setForm({ ...form, detail: event.target.value })
                                  }
                                />
                              </div>
                              <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                                <div>
                                  <label className="label" htmlFor={`ai-edit-duration-${step.id}`}>
                                    计时（秒）
                                  </label>
                                  <input
                                    id={`ai-edit-duration-${step.id}`}
                                    className="input"
                                    type="number"
                                    min={1}
                                    max={3600}
                                    value={form.duration}
                                    placeholder="不计时"
                                    onChange={(event) =>
                                      setForm({ ...form, duration: event.target.value })
                                    }
                                  />
                                </div>
                                <div>
                                  <label className="label" htmlFor={`ai-edit-cautions-${step.id}`}>
                                    注意事项
                                  </label>
                                  <input
                                    id={`ai-edit-cautions-${step.id}`}
                                    className="input"
                                    value={form.cautions}
                                    maxLength={300}
                                    placeholder="可选"
                                    onChange={(event) =>
                                      setForm({ ...form, cautions: event.target.value })
                                    }
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn-ghost px-3 py-2 text-xs"
                                  onClick={() => {
                                    setEditingId(null)
                                    setError('')
                                  }}
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary px-4 py-2 text-xs"
                                  onClick={() => saveEdit(step)}
                                >
                                  完成编辑
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <h4 className="mt-1.5 text-[15px] font-medium leading-snug text-ink">
                                {step.title}
                              </h4>
                              <p className="mt-1.5 whitespace-pre-wrap text-[12px] leading-relaxed text-steel">
                                {step.detail || '未提供操作说明，请人工补充。'}
                              </p>

                              {step.cautions && (
                                <p className="mt-2 rounded-lg border border-amber/20 bg-amber/[0.05] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#8A5A12]">
                                  注意：{step.cautions}
                                </p>
                              )}

                              {step.needsReview && step.reviewReasons.length > 0 && (
                                <ul className="mt-2 space-y-1 text-[10px] leading-relaxed text-[#9A6A12]">
                                  {step.reviewReasons.map((reason) => (
                                    <li key={reason}>· {reason}</li>
                                  ))}
                                </ul>
                              )}

                              <div className="mt-3 flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => showStepSource(step)}
                                  disabled={!step.source?.excerpt}
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink disabled:opacity-35"
                                >
                                  <FileSearch size={12} />
                                  查看原文
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEdit(step)}
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink"
                                >
                                  <Pencil size={12} />
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onChange({
                                      ...result,
                                      steps: result.steps.filter((item) => item.id !== step.id),
                                    })
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-steel transition hover:bg-coral/10 hover:text-[#C9463A]"
                                >
                                  <Trash2 size={12} />
                                  删除
                                </button>
                                {step.needsReview && (
                                  <button
                                    type="button"
                                    onClick={() => markReviewed(step)}
                                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] text-aqua-dim transition hover:bg-aqua/10"
                                  >
                                    <Check size={12} />
                                    标记已核对
                                  </button>
                                )}
                              </div>

                              {step.source?.excerpt && sourceOpen && (
                                <div className="mt-2 rounded-lg border border-ink/[0.08] bg-mist/60 px-3 py-2.5 lg:hidden">
                                  <p className="text-[10px] tracking-wide text-steel/70">
                                    {step.source.documentName}
                                    {step.source.section ? ` · ${step.source.section}` : ''}
                                    {step.source.page ? ` · 第 ${step.source.page} 页` : ''}
                                  </p>
                                  <p className="mt-1.5 text-[11px] leading-relaxed text-ink/75">
                                    {step.source.excerpt}
                                  </p>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
                {result.steps.length === 0 && (
                  <div className="rounded-xl border border-dashed border-ink/15 bg-white px-4 py-8 text-center">
                    <p className="text-[13px] text-steel">没有可导入的步骤</p>
                    <p className="mt-1 text-[11px] text-steel/60">
                      请返回修改原文范围，或重新分析。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-10 border-t border-ink/[0.08] bg-white/95 px-4 py-3 pb-safe backdrop-blur sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink"
            >
              <ChevronLeft size={13} />
              返回修改原文
            </button>
            <button
              type="button"
              onClick={onReanalyze}
              className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-[11px] text-steel transition hover:bg-ink/5 hover:text-ink"
            >
              <RefreshCw size={13} />
              重新分析
            </button>
          </div>
          <button
            type="button"
            onClick={requestImport}
            disabled={result.blocked || selectedSteps.length === 0}
            className="btn-primary px-5 py-2.5 text-xs"
          >
            <Sparkles size={14} />
            确认导入 {selectedSteps.length > 0 ? `(${selectedSteps.length})` : ''}
          </button>
        </div>
      </div>

      {conflictOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-deep/45 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md animate-rise rounded-2xl border border-ink/10 bg-white p-5 shadow-instrument">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-steel">
              Existing content
            </p>
            <h3 className="mt-2 text-lg font-semibold text-ink">当前实验已有内容</h3>
            <p className="mt-2 text-[12px] leading-relaxed text-steel">
              检测到现有名称、目的或 {existingStepCount} 个手动步骤。默认不会未经确认覆盖已有内容。
            </p>
            <div className="mt-3 rounded-lg border border-ink/[0.08] bg-mist/60 px-3 py-2.5 text-[11px] leading-relaxed text-steel">
              <p className="truncate">现有名称：{existingName || '未填写'}</p>
              <p className="mt-1 line-clamp-2">现有目的：{existingPurpose || '未填写'}</p>
            </div>
            <div className="mt-4 grid gap-2">
              <button
                type="button"
                onClick={() => applyImport('append')}
                className="btn-primary w-full py-2.5 text-xs"
              >
                追加到现有步骤（保留已有内容）
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="btn-danger w-full py-2.5 text-xs"
              >
                替换现有步骤与基本信息
              </button>
              <button
                type="button"
                onClick={() => setConflictOpen(false)}
                className="btn-ghost w-full py-2 text-xs"
              >
                取消导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
