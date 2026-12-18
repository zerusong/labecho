import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock3,
  Info,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { Experiment, ExperimentStep } from '../types'
import { createId } from '../lib/id'
import { findExperiment, saveExperiment } from '../lib/storage'
import { SafetyNotice } from '../components/SafetyNotice'
import { AIImportModal } from '../features/ai-import/AIImportModal'
import type {
  ImportMode,
  ImportedExperimentPayload,
} from '../features/ai-import/types'

interface StepDraft {
  id: string
  title: string
  detail: string
  duration: string
  cautions: string
}

const QUICK_DURATIONS = [15, 30, 60, 180]

function emptyStep(): StepDraft {
  return { id: createId('step'), title: '', detail: '', duration: '', cautions: '' }
}

function toDraft(step: ExperimentStep): StepDraft {
  return {
    id: step.id,
    title: step.title,
    detail: step.detail,
    duration: step.durationSec ? String(step.durationSec) : '',
    cautions: step.cautions ?? '',
  }
}

export default function EditorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [source] = useState<Experiment | undefined>(() => (id ? findExperiment(id) : undefined))
  const [name, setName] = useState(source?.name ?? '')
  const [purpose, setPurpose] = useState(source?.purpose ?? '')
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    source && source.steps.length > 0 ? source.steps.map(toDraft) : [emptyStep()],
  )
  const [nameError, setNameError] = useState('')
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [aiOpen, setAiOpen] = useState(false)
  const [importNotice, setImportNotice] = useState('')

  const isEditing = Boolean(id)
  const hasExistingContent =
    name.trim().length > 0 ||
    purpose.trim().length > 0 ||
    steps.some(
      (step) =>
        step.title.trim() || step.detail.trim() || step.duration.trim() || step.cautions.trim(),
    )

  const updateStep = (stepId: string, patch: Partial<StepDraft>) => {
    setSteps((prev) => prev.map((step) => (step.id === stepId ? { ...step, ...patch } : step)))
    setStepErrors((prev) => {
      if (!prev[stepId]) return prev
      const next = { ...prev }
      delete next[stepId]
      return next
    })
  }

  const addStep = () => {
    setSteps((prev) => [...prev, emptyStep()])
  }

  const removeStep = (stepId: string) => {
    setSteps((prev) => (prev.length <= 1 ? prev : prev.filter((step) => step.id !== stepId)))
  }

  const moveStep = (index: number, direction: -1 | 1) => {
    setSteps((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const handleAIImport = (payload: ImportedExperimentPayload, mode: ImportMode) => {
    const imported: StepDraft[] = payload.steps.map((step) => ({
      id: createId('step'),
      title: step.title,
      detail: step.detail,
      duration: step.durationSec ? String(step.durationSec) : '',
      cautions: step.cautions ?? '',
    }))
    const safeImported = imported.length > 0 ? imported : [emptyStep()]

    if (mode === 'replace') {
      setSteps(safeImported)
      if (payload.name.trim()) setName(payload.name.trim())
      if (payload.purpose.trim()) setPurpose(payload.purpose.trim())
    } else {
      setName((prev) => (prev.trim() ? prev : payload.name.trim()))
      setPurpose((prev) => (prev.trim() ? prev : payload.purpose.trim()))
      setSteps((prev) => {
        const existing = prev.filter(
          (step) =>
            step.title.trim() ||
            step.detail.trim() ||
            step.duration.trim() ||
            step.cautions.trim(),
        )
        return [...existing, ...safeImported]
      })
    }

    setStepErrors({})
    setFormError('')
    setNameError('')
    setAiOpen(false)
    setImportNotice(
      `已导入 ${payload.steps.length} 个步骤。请核对内容、顺序与计时后再保存实验流程。`,
    )
    window.setTimeout(() => {
      document.getElementById('steps-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
  }

  const handleSave = () => {
    const trimmedName = name.trim()
    let hasError = false
    if (!trimmedName) {
      setNameError('请填写实验名称')
      hasError = true
    } else {
      setNameError('')
    }

    const nextStepErrors: Record<string, string> = {}
    steps.forEach((step) => {
      const duration = step.duration.trim()
      if (!step.title.trim()) {
        nextStepErrors[step.id] = '请填写步骤内容'
      } else if (duration) {
        const parsed = Number(duration)
        if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 3600) {
          nextStepErrors[step.id] = '计时时长需为 1–3600 之间的整数秒'
        }
      }
    })
    setStepErrors(nextStepErrors)
    if (Object.keys(nextStepErrors).length > 0) hasError = true

    if (hasError) {
      setFormError('还有必填内容未完成，请检查标记的位置。')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setFormError('')

    const now = Date.now()
    const experiment: Experiment = {
      id: source?.id ?? createId('exp'),
      name: trimmedName,
      purpose: purpose.trim(),
      createdAt: source?.createdAt ?? now,
      updatedAt: now,
      builtin: false,
      steps: steps.map((step) => ({
        id: step.id,
        title: step.title.trim(),
        detail: step.detail.trim(),
        durationSec: step.duration.trim() ? Number(step.duration) : undefined,
        cautions: step.cautions.trim() || undefined,
      })),
    }
    saveExperiment(experiment)
    navigate('/')
  }

  if (isEditing && !source) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.28em] text-steel">404 / Not found</p>
        <h1 className="text-2xl font-semibold text-ink">没有找到这个实验</h1>
        <p className="max-w-sm text-sm leading-relaxed text-steel">
          它可能已被删除。你可以返回首页重新创建，历史实验记录不会受到影响。
        </p>
        <Link to="/" className="btn-primary mt-2">
          返回首页
        </Link>
      </div>
    )
  }

  if (isEditing && source?.builtin) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.28em] text-steel">Built-in experiment</p>
        <h1 className="text-2xl font-semibold text-ink">示范实验保持固定流程</h1>
        <p className="max-w-md text-sm leading-relaxed text-steel">
          内置示范实验用于比赛现场展示，不支持修改。你可以新建一份自己的实验流程，自由设置步骤和计时。
        </p>
        <div className="flex gap-3">
          <Link to="/" className="btn-outline">
            返回首页
          </Link>
          <Link to="/experiment/new" className="btn-primary">
            新建实验
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-mist pb-24">
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-mist/90 backdrop-blur-md">
        <div className="mx-auto flex h-[64px] max-w-3xl items-center justify-between px-5 sm:px-8">
          <button type="button" onClick={() => navigate(-1)} className="btn-ghost -ml-2 px-3">
            <ArrowLeft size={17} />
            返回
          </button>
          <p className="text-sm font-medium text-ink">
            {isEditing ? '编辑实验流程' : '新建实验流程'}
          </p>
          <button type="button" onClick={handleSave} className="btn-primary px-4 py-2.5 text-xs">
            <Save size={14} />
            保存
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pt-8 sm:px-8 sm:pt-10">
        <div className="mb-8">
          <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-steel">
            {isEditing ? 'Edit protocol' : 'New protocol'}
          </p>
          <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-ink sm:text-[32px]">
            {isEditing ? '调整你的实验流程' : '建立一份新的实验流程'}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-steel">
            只需填写名称、目的与操作步骤。进入带计时的步骤时，助手会自动开始倒计时并播报内容。
          </p>
        </div>

        {formError && (
          <div className="mb-6 rounded-xl border border-coral/30 bg-coral/[0.07] px-4 py-3 text-[13px] text-[#A83C32]">
            {formError}
          </div>
        )}

        <section className="card p-5 sm:p-6">
          <div className="mb-5 flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-[0.2em] text-steel">01</span>
            <h2 className="text-[15px] font-semibold text-ink">基本信息</h2>
          </div>

          <div>
            <label className="label" htmlFor="experiment-name">
              实验名称 <span className="text-coral">*</span>
            </label>
            <input
              id="experiment-name"
              className={`input ${nameError ? 'border-coral/60 ring-2 ring-coral/15' : ''}`}
              value={name}
              maxLength={60}
              placeholder="例如：家兔血液涂片观察"
              onChange={(event) => {
                setName(event.target.value)
                if (nameError) setNameError('')
              }}
            />
            {nameError && <p className="mt-1.5 text-xs text-[#C9463A]">{nameError}</p>}
          </div>

          <div className="mt-5">
            <label className="label" htmlFor="experiment-purpose">
              实验目的
            </label>
            <textarea
              id="experiment-purpose"
              className="textarea min-h-[88px]"
              value={purpose}
              maxLength={300}
              placeholder="简单描述本次实验要观察或验证的内容"
              onChange={(event) => setPurpose(event.target.value)}
            />
            <p className="mt-1.5 text-[11px] text-steel/70">
              实验目的会写入最终实验记录，留空时记录中显示“未填写”。
            </p>
          </div>
        </section>

        <section id="steps-section" className="mt-6 scroll-mt-24">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] tracking-[0.2em] text-steel">02</span>
              <h2 className="text-[15px] font-semibold text-ink">操作步骤</h2>
            </div>
            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                <span className="text-xs text-steel">{steps.length} 个步骤</span>
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-aqua-dim/25 bg-gradient-to-r from-aqua/10 via-[#EEF3FF] to-[#F3EEFF] px-3.5 py-2 text-xs font-medium text-aqua-dim shadow-sm transition-all duration-200 hover:border-aqua-dim/50 hover:shadow-[0_0_24px_rgba(47,224,194,0.22)] hover:brightness-[1.02] active:scale-[0.98] sm:w-auto"
                >
                  <Sparkles
                    size={14}
                    className="transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110"
                  />
                  AI 智能导入
                </button>
              </div>
              <p className="text-left text-[11px] leading-relaxed text-steel/70 sm:text-right">
                上传论文或实验指导书，自动整理实验内容。
              </p>
            </div>
          </div>

          {importNotice && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-aqua-dim/25 bg-aqua/[0.07] px-4 py-3">
              <p className="flex items-start gap-2 text-[12px] leading-relaxed text-aqua-dim">
                <Sparkles size={14} className="mt-0.5 shrink-0" />
                {importNotice}
              </p>
              <button
                type="button"
                aria-label="关闭导入提示"
                onClick={() => setImportNotice('')}
                className="shrink-0 rounded-full p-1 text-aqua-dim/70 transition hover:bg-aqua/10"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <div className="space-y-4">
            {steps.map((step, index) => (
              <div
                key={step.id}
                id={`step-${step.id}`}
                className={`card p-5 transition-colors sm:p-6 ${
                  stepErrors[step.id] ? 'border-coral/40' : ''
                }`}
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 min-w-7 items-center justify-center rounded-md bg-ink/[0.05] px-1.5 font-mono text-[11px] text-steel">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="text-xs text-steel">步骤内容</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="上移步骤"
                      disabled={index === 0}
                      onClick={() => moveStep(index, -1)}
                      className="rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink disabled:opacity-25"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="下移步骤"
                      disabled={index === steps.length - 1}
                      onClick={() => moveStep(index, 1)}
                      className="rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink disabled:opacity-25"
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="删除步骤"
                      disabled={steps.length <= 1}
                      onClick={() => removeStep(step.id)}
                      className="rounded-full p-2 text-steel transition hover:bg-coral/10 hover:text-[#C9463A] disabled:opacity-25"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor={`title-${step.id}`}>
                    步骤标题 <span className="text-coral">*</span>
                  </label>
                  <input
                    id={`title-${step.id}`}
                    className="input"
                    value={step.title}
                    maxLength={80}
                    placeholder="例如：静置观察"
                    onChange={(event) => updateStep(step.id, { title: event.target.value })}
                  />
                </div>

                <div className="mt-4">
                  <label className="label" htmlFor={`detail-${step.id}`}>
                    操作说明
                  </label>
                  <textarea
                    id={`detail-${step.id}`}
                    className="textarea min-h-[72px]"
                    value={step.detail}
                    maxLength={800}
                    placeholder="描述需要注意的动作或观察重点，语音播报时会完整读出"
                    onChange={(event) => updateStep(step.id, { detail: event.target.value })}
                  />
                </div>

                <div className="mt-4">
                  <label className="label" htmlFor={`cautions-${step.id}`}>
                    注意事项（可选）
                  </label>
                  <textarea
                    id={`cautions-${step.id}`}
                    className="textarea min-h-[60px]"
                    value={step.cautions}
                    maxLength={300}
                    placeholder="例如：保持相同光照条件；如发现异常，单独记录"
                    onChange={(event) => updateStep(step.id, { cautions: event.target.value })}
                  />
                  <p className="mt-1.5 text-[11px] text-steel/70">
                    会随步骤一起展示，并在语音播报中作为“注意”内容提示。
                  </p>
                </div>

                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="label mb-0 inline-flex items-center gap-1.5" htmlFor={`duration-${step.id}`}>
                      <Clock3 size={13} />
                      计时时长（秒）
                    </label>
                    <span className="text-[11px] text-steel/70">留空表示本步不计时</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                      id={`duration-${step.id}`}
                      className="input w-28"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={3600}
                      step={1}
                      value={step.duration}
                      placeholder="不计时"
                      onChange={(event) => updateStep(step.id, { duration: event.target.value })}
                    />
                    {QUICK_DURATIONS.map((seconds) => (
                      <button
                        key={seconds}
                        type="button"
                        onClick={() => updateStep(step.id, { duration: String(seconds) })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                          step.duration === String(seconds)
                            ? 'border-aqua-dim/40 bg-aqua/10 text-aqua-dim'
                            : 'border-ink/10 bg-white text-steel hover:border-ink/25'
                        }`}
                      >
                        {seconds}s
                      </button>
                    ))}
                    {step.duration && (
                      <button
                        type="button"
                        onClick={() => updateStep(step.id, { duration: '' })}
                        className="text-[11px] text-steel underline-offset-2 hover:underline"
                      >
                        清除
                      </button>
                    )}
                  </div>
                  {stepErrors[step.id] && (
                    <p className="mt-1.5 text-xs text-[#C9463A]">{stepErrors[step.id]}</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addStep}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-ink/20 bg-white/40 py-4 text-sm text-steel transition hover:border-aqua-dim/50 hover:bg-white hover:text-ink"
          >
            <Plus size={16} />
            添加步骤
          </button>
        </section>

        <section className="mt-6 space-y-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-ink/[0.08] bg-white/60 px-4 py-3.5">
            <Info size={15} className="mt-0.5 shrink-0 text-aqua-dim" />
            <p className="text-xs leading-relaxed text-steel">
              进入带计时的步骤时，倒计时会自动开始；计时结束后会提示并等待你确认，不会自动跳转。实验过程中说“记录现象”或“记录异常”，内容会连同时间与步骤写入记录。
            </p>
          </div>
          <SafetyNotice />
        </section>

        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => navigate(-1)} className="btn-outline">
            取消
          </button>
          <button type="button" onClick={handleSave} className="btn-primary">
            <Save size={15} />
            保存实验流程
          </button>
        </div>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center pb-4 sm:hidden">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-ink/10 bg-white/90 px-2 py-2 shadow-instrument backdrop-blur">
          <button type="button" onClick={() => navigate(-1)} className="btn-ghost px-4 py-2 text-xs">
            取消
          </button>
          <button type="button" onClick={handleSave} className="btn-primary px-5 py-2.5 text-xs">
            <Save size={14} />
            保存流程
          </button>
        </div>
      </div>

      <AIImportModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        existing={{
          name,
          purpose,
          steps: steps.map((step) => ({
            title: step.title,
            detail: step.detail,
            durationSec: step.duration.trim() ? Number(step.duration) : undefined,
          })),
        }}
        hasExistingContent={hasExistingContent}
        onImport={handleAIImport}
      />
    </div>
  )
}
