import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Clock3,
  Droplets,
  Eye,
  FlaskConical,
  History,
  Leaf,
  ListChecks,
  Mic,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Timer,
  Trash2,
  Volume2,
} from 'lucide-react'
import { Brand } from '../components/Brand'
import { ConfirmDialog } from '../components/Modal'
import { VoiceWave } from '../components/VoiceWave'
import { SafetyNotice } from '../components/SafetyNotice'
import type { Experiment, LabRecord, Session } from '../types'
import {
  clearActiveSession,
  deleteExperiment,
  deleteRecord,
  loadActiveSession,
  loadExperiments,
  loadRecords,
  resetDemoExperiment,
  saveExperiment,
} from '../lib/storage'
import { createId } from '../lib/id'
import { formatDate, formatDateTime, formatDuration } from '../lib/time'
import { getSpeechSupport } from '../lib/support'
import { AISettingsModal } from '../features/ai-settings/AISettingsModal'
import { useAISettings } from '../features/ai-settings/AISettingsContext'
import type { AIModelStatus } from '../features/ai-settings/types'

type DeleteTarget =
  | { kind: 'experiment'; id: string; name: string }
  | { kind: 'record'; id: string; name: string }
  | null

const CAPABILITIES = [
  { icon: Mic, title: '语音控制步骤', desc: '“下一步”“重复一遍”' },
  { icon: Timer, title: '自动计时', desc: '进入步骤即开始倒计时' },
  { icon: Eye, title: '语音记录现象', desc: '原始描述与时间自动留存' },
  { icon: ClipboardList, title: '生成实验记录', desc: '导出 Markdown 或打印 PDF' },
]

const SUBJECT_EXAMPLES: Array<{
  key: string
  icon: typeof Leaf
  subject: string
  name: string
  purpose: string
  accent: string
  steps: Array<[string, string, number?]>
}> = [
  {
    key: 'leaf-stomata',
    icon: Leaf,
    subject: '植物学',
    name: '植物叶片气孔观察',
    purpose: '学习制作临时装片，观察叶片下表皮气孔与保卫细胞。',
    accent: 'border-[#2F9E6E]/25 bg-[#F3FBF7] text-[#237552]',
    steps: [
      ['清洁载玻片', '用擦镜纸清洁载玻片和盖玻片，避免指纹影响观察。'],
      ['撕取表皮', '用镊子从叶片背面撕取一小块下表皮，平展在载玻片水滴中。'],
      ['加盖盖玻片', '用镊子将盖玻片一侧先接触水滴，再缓慢放下，避免产生气泡。'],
      ['低倍镜观察', '在低倍镜下寻找气孔，记录保卫细胞形态与分布，30 秒后进入下一步。', 30],
    ],
  },
  {
    key: 'ph-color',
    icon: Droplets,
    subject: '化学',
    name: '溶液 pH 比色观察',
    purpose: '使用 pH 试纸比较三种模拟溶液的酸碱性，学习规范记录颜色变化。',
    accent: 'border-[#5F7BE0]/25 bg-[#F5F7FF] text-[#3D55B8]',
    steps: [
      ['标记样品', '为三份模拟溶液标记 1、2、3 号，核对标签。'],
      ['蘸取溶液', '用洁净玻璃棒分别蘸取少量溶液，点在 pH 试纸中部。'],
      ['对照比色卡', '静置观察 10 秒后，将试纸颜色与标准比色卡对照。', 10],
      ['记录结果', '记录每份溶液的近似 pH 与颜色，发现异常单独记录。'],
    ],
  },
]

const AI_STATUS_DOTS: Record<AIModelStatus, string> = {
  local: 'bg-steel/45',
  unconfigured: 'bg-amber',
  locked: 'bg-amber',
  configured: 'bg-amber',
  connected: 'bg-[#2F9E6E]',
  error: 'bg-coral',
}

export default function HomePage() {
  const navigate = useNavigate()
  const ai = useAISettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [experiments, setExperiments] = useState<Experiment[]>(() => loadExperiments())
  const [records, setRecords] = useState<LabRecord[]>(() => loadRecords())
  const [activeSession, setActiveSession] = useState<Session | null>(() => loadActiveSession())
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null)
  const [pendingStart, setPendingStart] = useState<Experiment | null>(null)
  const [showAllHistory, setShowAllHistory] = useState(false)
  const [demoSeconds, setDemoSeconds] = useState(8)

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setDemoSeconds((value) => (value <= 1 ? 8 : value - 1))
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [])

  const support = useMemo(() => getSpeechSupport(), [])
  const demo = experiments.find((exp) => exp.builtin) ?? experiments[0]
  const visibleRecords = showAllHistory ? records : records.slice(0, 4)

  const refresh = () => {
    setExperiments(loadExperiments())
    setRecords(loadRecords())
    setActiveSession(loadActiveSession())
  }

  const startExperiment = (experiment: Experiment) => {
    const active = loadActiveSession()
    if (active && active.experiment.id !== experiment.id) {
      setPendingStart(experiment)
      return
    }
    navigate(`/run/${experiment.id}`)
  }

  const confirmPendingStart = () => {
    if (!pendingStart) return
    clearActiveSession()
    const target = pendingStart
    setPendingStart(null)
    navigate(`/run/${target.id}`)
  }

  const handleDelete = () => {
    if (!deleteTarget) return
    if (deleteTarget.kind === 'experiment') {
      const active = loadActiveSession()
      if (active?.experiment.id === deleteTarget.id) {
        clearActiveSession()
        setActiveSession(null)
      }
      deleteExperiment(deleteTarget.id)
    } else {
      deleteRecord(deleteTarget.id)
    }
    setDeleteTarget(null)
    refresh()
  }

  const continueSession = () => {
    if (activeSession) navigate(`/run/${activeSession.experiment.id}`)
  }

  const discardSession = () => {
    clearActiveSession()
    setActiveSession(null)
  }

  const handleResetDemo = () => {
    resetDemoExperiment()
    setActiveSession(null)
    refresh()
  }

  const createSubjectExample = (example: (typeof SUBJECT_EXAMPLES)[number]) => {
    const now = Date.now()
    const experiment: Experiment = {
      id: createId('exp'),
      name: example.name,
      purpose: example.purpose,
      builtin: false,
      createdAt: now,
      updatedAt: now,
      steps: example.steps.map(([title, detail, durationSec]) => ({
        id: createId('step'),
        title,
        detail,
        durationSec,
      })),
    }
    saveExperiment(experiment)
    setExperiments(loadExperiments())
    navigate(`/experiment/${experiment.id}/edit`)
  }

  return (
    <div className="min-h-dvh bg-mist">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-mist/85 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href="/" aria-label="实验台分身首页" className="shrink-0">
            <Brand compact hideTextOnMobile />
          </a>
          <nav className="flex shrink-0 items-center gap-0.5 sm:gap-3">
            <a href="#experiments" className="btn-ghost hidden sm:inline-flex">
              我的实验
            </a>
            <a
              href="#history"
              className="btn-ghost inline-flex whitespace-nowrap px-2 sm:px-5"
            >
              <History size={15} />
              <span className="hidden sm:inline">历史记录</span>
              <span className="sm:hidden">历史</span>
            </a>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="AI 服务商设置"
              title="AI 服务商设置"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink/10 bg-white/70 text-steel transition hover:border-aqua-dim/40 hover:bg-white hover:text-ink"
            >
              <Settings size={17} />
              <span
                className={`absolute right-1 top-1 h-2 w-2 rounded-full ring-2 ring-mist ${AI_STATUS_DOTS[ai.modelStatus]}`}
              />
            </button>
            <button
              type="button"
              onClick={() => navigate('/experiment/new')}
              className="btn-primary ml-0.5 shrink-0 whitespace-nowrap px-3 py-2.5 text-[13px] sm:ml-1 sm:px-5"
            >
              <Plus size={15} />
              <span className="hidden min-[400px]:inline">新建实验</span>
              <span className="min-[400px]:hidden">新建</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        {activeSession && (
          <section className="mt-6 animate-rise overflow-hidden rounded-2xl border border-aqua/25 bg-deep p-5 text-ice shadow-instrument sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-aqua/30 bg-aqua/10 text-aqua">
                  <History size={18} />
                </span>
                <div>
                  <p className="text-[11px] tracking-[0.2em] text-aqua/70">未完成的实验</p>
                  <p className="mt-1.5 text-lg font-medium">{activeSession.experiment.name}</p>
                  <p className="mt-1 text-[13px] text-ice/50">
                    已进行到第 {activeSession.currentIndex + 1} 步 / 共{' '}
                    {activeSession.experiment.steps.length} 步 · 开始于{' '}
                    {formatDateTime(activeSession.startedAt)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="btn inline-flex items-center gap-1.5 border border-white/10 px-3.5 py-2.5 text-xs text-ice/60 hover:bg-white/5"
                >
                  <RotateCcw size={13} />
                  重置示范状态
                </button>
                <button
                  type="button"
                  onClick={discardSession}
                  className="btn border border-white/10 px-3.5 py-2.5 text-xs text-ice/60 hover:bg-white/5"
                >
                  放弃
                </button>
                <button type="button" onClick={continueSession} className="btn-aqua px-5 py-2.5 text-xs">
                  继续实验
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </section>
        )}
        {/* Hero */}
        <section className="relative overflow-hidden pt-12 sm:pt-16 lg:pt-20">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] paper-grid" aria-hidden="true" />
          <div className="relative grid items-center gap-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16">
            <div>
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3.5 py-1.5 text-[11px] tracking-wide text-steel">
                <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
                面向实验课的免触屏语音助手
              </p>
              <h1 className="text-[38px] font-semibold leading-[1.18] tracking-tight text-ink sm:text-[54px] lg:text-[58px]">
                双手留给实验，
                <br />
                <span className="relative inline-block">
                  剩下的交给我。
                  <span className="absolute -bottom-2 left-0 h-[3px] w-full rounded-full bg-aqua/70 sm:-bottom-3" />
                </span>
              </h1>
              <p className="mt-8 max-w-xl text-[15px] leading-7 text-steel sm:text-base">
                戴上手套，也能用一句话完成实验。LabEcho
                听懂你的中文指令，自动播报步骤、计时、记录异常，并在实验结束后整理出一份可编辑、可导出的实验记录。
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  className="btn-aqua h-14 px-7 text-[15px]"
                  onClick={() => demo && startExperiment(demo)}
                >
                  <Play size={17} fill="currentColor" />
                  立即体验示范实验
                </button>
                <button
                  type="button"
                  className="btn-outline h-14 px-6 text-[15px]"
                  onClick={() => navigate('/experiment/new')}
                >
                  <Plus size={17} />
                  创建我的实验
                </button>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-steel">
                <span className="inline-flex items-center gap-1.5">
                  <Mic size={13} className={support.recognition ? 'text-aqua-dim' : 'text-amber'} />
                  {support.recognition ? '语音识别可用' : '语音识别不可用，可用文字指令'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 size={13} className={support.synthesis ? 'text-aqua-dim' : 'text-amber'} />
                  {support.synthesis ? '中文语音播报可用' : '语音播报不可用'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-steel/40" />
                  无需登录 · 数据仅保存在本机
                </span>
              </div>
            </div>

            {/* 界面示例 */}
            <div className="relative">
              <div className="absolute -inset-6 rounded-[36px] bg-aqua/5 blur-2xl" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-[26px] border border-edge bg-abyss p-5 text-ice shadow-instrument sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-aqua/70">
                    Demo preview
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-aqua/25 bg-aqua/10 px-2.5 py-1 text-[10px] text-aqua">
                    <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-aqua" />
                    正在聆听
                  </span>
                </div>

                <div className="mt-6 flex items-baseline justify-between">
                  <div>
                    <p className="text-[11px] tracking-[0.16em] text-ice/35">模拟样品外观观察实验</p>
                    <p className="mt-2 text-[26px] font-medium leading-tight tracking-tight text-ice">
                      静置观察
                    </p>
                  </div>
                  <span className="font-mono text-sm text-ice/40">03 / 05</span>
                </div>

                <div className="mt-6 rounded-xl border border-edge bg-deep/50 p-4">
                  <div className="flex items-center justify-between text-[11px] text-ice/40">
                    <span>自动计时 · 循环演示</span>
                    <span className="font-mono text-xl text-aqua">
                      00:{String(demoSeconds).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="mt-3 h-1 overflow-hidden rounded-full bg-edge/70">
                    <div
                      className="h-full rounded-full bg-aqua/80 transition-[width] duration-1000 ease-linear"
                      style={{ width: `${(demoSeconds / 8) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="mt-5 space-y-2.5 text-[13px] leading-relaxed">
                  <p className="rounded-lg rounded-tl-sm bg-white/[0.06] px-3.5 py-2.5 text-ice/70">
                    <span className="mr-2 text-[10px] tracking-wider text-aqua/70">你</span>
                    记录异常，B组样品出现明显浑浊。
                  </p>
                  <p className="rounded-lg rounded-tl-sm border border-aqua/15 bg-aqua/[0.07] px-3.5 py-2.5 text-aqua-soft">
                    <span className="mr-2 text-[10px] tracking-wider text-aqua/70">LabEcho</span>
                    已记录，包含当前时间与步骤。
                  </p>
                </div>

                <div className="mt-5">
                  <VoiceWave state="listening" bars={24} />
                </div>

                <div className="mt-5 grid grid-cols-3 gap-2 border-t border-edge pt-4 text-center">
                  {['语音识别', '自动计时', '结构化记录'].map((item) => (
                    <span key={item} className="text-[10px] tracking-wide text-ice/35">
                      {item}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-steel/70">
                <span>界面示例 · 实际效果请在示范实验中体验</span>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1 text-aqua-dim underline-offset-2 hover:underline"
                >
                  <RotateCcw size={11} />
                  重置示范状态
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 能力概览 */}
        <section className="mt-14 border-y border-ink/[0.07] py-6 sm:mt-20">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-white text-aqua-dim">
                  <Icon size={16} strokeWidth={1.8} />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-ink">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-steel">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 实验列表 */}
        <section id="experiments" className="mt-16 scroll-mt-24 sm:mt-20">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-steel">01 / Experiments</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">实验流程</h2>
              <p className="mt-2 text-sm text-steel">选择内置示范，或创建贴合自己课程的操作流程。</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/experiment/new')}
              className="btn-outline hidden shrink-0 px-4 py-2.5 text-xs sm:inline-flex"
            >
              <Plus size={14} />
              新建实验
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {experiments.map((experiment) => {
              const timedSteps = experiment.steps.filter((step) => step.durationSec).length
              const isActive = activeSession?.experiment.id === experiment.id
              return (
                <article
                  key={experiment.id}
                  className="card group flex flex-col p-5 transition-colors hover:border-ink/20 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] tracking-wide ${
                        experiment.builtin
                          ? 'bg-aqua/10 text-aqua-dim'
                          : 'bg-ink/[0.06] text-steel'
                      }`}
                    >
                      <FlaskConical size={11} />
                      {experiment.builtin ? '示范实验' : '我的实验'}
                    </span>
                    {!experiment.builtin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`编辑 ${experiment.name}`}
                          onClick={() => navigate(`/experiment/${experiment.id}/edit`)}
                          className="rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label={`删除 ${experiment.name}`}
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'experiment',
                              id: experiment.id,
                              name: experiment.name,
                            })
                          }
                          className="rounded-full p-2 text-steel transition hover:bg-coral/10 hover:text-[#C9463A]"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-ink">
                    {experiment.name}
                  </h3>
                  <p className="mt-2 line-clamp-2 min-h-[42px] text-[13px] leading-relaxed text-steel">
                    {experiment.purpose || '未填写实验目的'}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-steel">
                    <span className="inline-flex items-center gap-1.5">
                      <ListChecks size={13} />
                      {experiment.steps.length} 个步骤
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Timer size={13} />
                      {timedSteps > 0 ? `${timedSteps} 个计时步骤` : '暂无计时'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays size={13} />
                      {formatDate(experiment.updatedAt)}
                    </span>
                  </div>

                  <div className="mt-5 flex items-center gap-2 border-t border-ink/[0.07] pt-4">
                    <button
                      type="button"
                      onClick={() => startExperiment(experiment)}
                      className="btn-primary flex-1 py-2.5 text-[13px]"
                    >
                      <Play size={14} fill="currentColor" />
                      {isActive ? '继续实验' : '开始实验'}
                    </button>
                    {!experiment.builtin && (
                      <button
                        type="button"
                        onClick={() => navigate(`/experiment/${experiment.id}/edit`)}
                        className="btn-outline px-4 py-2.5 text-[13px]"
                      >
                        编辑
                      </button>
                    )}
                  </div>
                </article>
              )
            })}

            <button
              type="button"
              onClick={() => navigate('/experiment/new')}
              className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-ink/20 bg-white/40 p-6 text-steel transition hover:border-aqua-dim/50 hover:bg-white hover:text-ink"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-ink/10 bg-white">
                <Plus size={19} />
              </span>
              <span className="text-sm font-medium">新建实验流程</span>
              <span className="max-w-[220px] text-center text-xs leading-relaxed text-steel">
                填写实验名称、目的与步骤，可为任一步骤设置计时
              </span>
            </button>
          </div>
        </section>

        {/* 学科示例 */}
        <section className="mt-14 sm:mt-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-steel">
                02 / Subject examples
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
                学科示例实验
              </h2>
              <p className="mt-2 text-sm text-steel">两个可直接使用的课堂示例，点击后生成可编辑流程。</p>
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {SUBJECT_EXAMPLES.map((example) => {
              const Icon = example.icon
              return (
                <article key={example.key} className={`card flex flex-col p-5 sm:p-6 ${example.accent}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-medium">
                      <Icon size={13} />
                      {example.subject}
                    </span>
                    <span className="text-[11px] opacity-70">{example.steps.length} 步</span>
                  </div>
                  <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-ink">
                    {example.name}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-steel">
                    {example.purpose}
                  </p>
                  <div className="mt-5 flex items-center gap-2 border-t border-ink/[0.07] pt-4">
                    <button
                      type="button"
                      onClick={() => createSubjectExample(example)}
                      className="btn-primary flex-1 py-2.5 text-[13px]"
                    >
                      <Plus size={14} />
                      使用此示例
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        {/* 历史记录 */}
        <section id="history" className="mt-16 scroll-mt-24 sm:mt-20">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.28em] text-steel">03 / Records</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">实验记录</h2>
              <p className="mt-2 text-sm text-steel">已完成的实验会自动保存在本机浏览器中。</p>
            </div>
            {records.length > 0 && (
              <span className="chip shrink-0">{records.length} 份记录</span>
            )}
          </div>

          {records.length === 0 ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink/15 bg-white/50 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-ink/10 bg-white text-steel">
                <ClipboardList size={20} />
              </span>
              <p className="mt-4 text-sm font-medium text-ink">还没有实验记录</p>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-steel">
                完成一次示范实验后，这里会自动生成包含操作时间轴、实验现象与异常情况的记录。
              </p>
            </div>
          ) : (
            <>
              <ul className="card mt-6 divide-y divide-ink/[0.06] overflow-hidden">
                {visibleRecords.map((record) => (
                  <li
                    key={record.id}
                    className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-mist/60 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/10 bg-mist text-steel sm:flex">
                      <FlaskConical size={15} />
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/record/${record.id}`)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[15px] font-medium text-ink">
                          {record.experimentName}
                        </p>
                        {record.anomalies.length > 0 && (
                          <span className="rounded-full bg-amber/15 px-2 py-0.5 text-[10px] text-[#9A6A12]">
                            {record.anomalies.length} 条异常
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-steel">
                        <span className="font-mono tabular-nums">{formatDateTime(record.startedAt)}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={11} />
                          {formatDuration(record.totalDurationMs)}
                        </span>
                        <span>{record.steps.filter((step) => step.timerStatus !== 'not-executed').length} 步已完成</span>
                      </p>
                    </button>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => navigate(`/record/${record.id}`)}
                        className="btn-ghost px-3 py-2 text-xs"
                      >
                        查看
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/record/${record.id}?edit=1`)}
                        className="inline-flex items-center gap-1 rounded-full border border-ink/10 px-3 py-2 text-[12px] text-steel transition hover:border-ink/20 hover:text-ink"
                      >
                        <Pencil size={13} />
                        编辑记录
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'record',
                            id: record.id,
                            name: record.experimentName,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-coral/20 px-3 py-2 text-[12px] text-[#B04A3E] transition hover:bg-coral/[0.06]"
                      >
                        <Trash2 size={13} />
                        删除记录
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              {records.length > 4 && (
                <div className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((value) => !value)}
                    className="btn-ghost text-xs"
                  >
                    {showAllHistory ? '收起历史记录' : `查看全部 ${records.length} 份记录`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* 安全与隐私 */}
        <section className="mt-16 space-y-4 sm:mt-20">
          <SafetyNotice />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-ink/[0.08] bg-white/60 px-4 py-3.5">
              <p className="text-[13px] font-medium text-ink">数据与隐私</p>
              <p className="mt-1 text-xs leading-relaxed text-steel">
                实验流程、记录与未完成进度仅保存在本机 localStorage，不会上传服务器；应用不保存原始录音。
              </p>
            </div>
            <div className="rounded-xl border border-ink/[0.08] bg-white/60 px-4 py-3.5">
              <p className="text-[13px] font-medium text-ink">语音服务说明</p>
              <p className="mt-1 text-xs leading-relaxed text-steel">
                部分浏览器的语音识别由浏览器厂商的在线服务提供，需要网络连接；使用前请留意实验室对设备的规范要求。
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/[0.07] py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Brand compact />
          <p className="text-[11px] leading-relaxed text-steel">
            实验台分身 LabEcho · TRAE 全国大学生创造力大赛（学习科研赛道）参赛作品
            <br className="hidden sm:block" />
            双手留给实验，剩下的交给我。
          </p>
        </div>
      </footer>

      <AISettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除${deleteTarget?.kind === 'record' ? '实验记录' : '实验'}？`}
        description={
          deleteTarget?.kind === 'record'
            ? `“${deleteTarget.name}”的实验记录将从本机删除，此操作不可撤销。`
            : `“${deleteTarget?.name ?? ''}”的实验流程将从本机删除，此操作不可撤销。已生成的实验记录不会受影响。`
        }
        confirmLabel="删除"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingStart)}
        title="开始新的实验？"
        description={`还有一份未完成的实验「${
          activeSession?.experiment.name ?? ''
        }」。开始新实验会结束并丢弃当前进度，已记录的操作时间轴也会一并清除。`}
        confirmLabel="开始新实验"
        cancelLabel="保留当前进度"
        onConfirm={confirmPendingStart}
        onCancel={() => setPendingStart(null)}
      />
    </div>
  )
}
