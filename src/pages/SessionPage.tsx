import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Eye,
  Flag,
  Info,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Timer,
  Undo2,
  Volume2,
} from 'lucide-react'
import type { Experiment, Session, SessionEvent } from '../types'
import { createSession, enterStep, makeEvent, remainingMs, settleForFinish, stepAnnouncement } from '../lib/sessionEngine'
import { buildRecord } from '../lib/records'
import { formatClock } from '../lib/time'
import {
  clearActiveSession,
  findExperiment,
  loadActiveSession,
  saveActiveSession,
  saveRecord,
} from '../lib/storage'
import { compactSpeech, parseCommand } from '../lib/commandParser'
import { playSoftBlip, playTimerChime, primeAudio } from '../lib/audio'
import { useVoiceAssistant, type CloudVoiceConfig } from '../hooks/useVoiceAssistant'
import { useWakeLock } from '../hooks/useWakeLock'
import { useAISettings } from '../features/ai-settings/AISettingsContext'
import { requestCommandInterpretation } from '../features/ai-import/aiClient'
import { CountdownRing, type RingStatus } from '../components/CountdownRing'
import { VoiceWave, type WaveState } from '../components/VoiceWave'
import { Timeline } from '../components/Timeline'
import { Modal, ConfirmDialog } from '../components/Modal'
import { CommandHelp } from '../components/CommandHelp'

export default function SessionPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [experiment] = useState<Experiment | undefined>(() => (id ? findExperiment(id) : undefined))
  const [initial] = useState<{ session: Session | null; resumed: boolean }>(() => {
    if (!experiment) return { session: null, resumed: false }
    const active = loadActiveSession()
    if (active && active.experiment.id === experiment.id) {
      return { session: active, resumed: true }
    }
    return { session: createSession(experiment), resumed: false }
  })

  const [session, setSession] = useState<Session | null>(initial.session)
  const sessionRef = useRef<Session | null>(initial.session)
  const commandHandlerRef = useRef<(text: string) => void>(() => undefined)
  const [now, setNow] = useState(() => Date.now())
  const [feedback, setFeedback] = useState(
    initial.resumed ? '已恢复未完成的实验，正在连接语音监听。' : '实验已开始，步骤与计时准备就绪。',
  )
  const [pendingEnd, setPendingEnd] = useState(false)
  const pendingEndRef = useRef(false)
  const [input, setInput] = useState('')
  const [endInput, setEndInput] = useState('')
  const [typedEcho, setTypedEcho] = useState('')
  const [helpOpen, setHelpOpen] = useState(false)
  const [recordOpen, setRecordOpen] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [recordMode, setRecordMode] = useState<'observation' | 'anomaly' | null>(null)
  const [recordDraft, setRecordDraft] = useState('')
  const [recordCard, setRecordCard] = useState<SessionEvent | null>(null)
  const [lastRecord, setLastRecord] = useState<SessionEvent | null>(null)
  const [understanding, setUnderstanding] = useState(false)
  const recordInputRef = useRef<HTMLInputElement | null>(null)
  const commandInputRef = useRef<HTMLInputElement | null>(null)
  const lastExecutedRef = useRef<{ key: string; at: number }>({ key: '', at: 0 })

  const ai = useAISettings()
  const cloudTts = useMemo<CloudVoiceConfig | null>(
    () =>
      ai.ttsConfigured
        ? {
            apiKey: ai.keyFor('tts'),
            providerId: ai.tts.providerId,
            baseUrl: ai.tts.baseUrl,
            modelId: ai.tts.modelId,
            voice: ai.activeProfile.ttsVoice,
            rate: ai.activeProfile.ttsRate,
          }
        : null,
    [
      ai.activeProfile.ttsRate,
      ai.activeProfile.ttsVoice,
      ai.keys,
      ai.tts.baseUrl,
      ai.tts.modelId,
      ai.tts.providerId,
      ai.ttsConfigured,
    ],
  )
  const cloudAsr = useMemo<CloudVoiceConfig | null>(
    () =>
      ai.asrConfigured
        ? {
            apiKey: ai.keyFor('asr'),
            providerId: ai.asr.providerId,
            baseUrl: ai.asr.baseUrl,
            modelId: ai.asr.modelId,
          }
        : null,
    [ai.asr.baseUrl, ai.asr.modelId, ai.asr.providerId, ai.asrConfigured, ai.keys],
  )

  const voice = useVoiceAssistant((text) => commandHandlerRef.current(text), {
    onBargeIn: () => {
      setFeedback('已停止播报，正在重新聆听。')
    },
    cloudTts,
    cloudAsr,
    browserVoiceName: ai.config.browserVoiceName,
    browserRate: ai.config.browserRate,
  })
  const { speak, startListening, stopListening } = voice
  const understandingRef = useRef(false)
  const wakeLock = useWakeLock(Boolean(session && session.status === 'active'))

  const total = session?.experiment.steps.length ?? 0
  const step = session ? session.experiment.steps[session.currentIndex] : undefined
  const timer = session?.timer ?? null
  const remaining = timer ? remainingMs(timer, now) : 0
  const timerTotalMs = timer ? timer.durationSec * 1000 : 0
  const ringStatus: RingStatus = timer ? timer.status : 'none'
  const isLastStep = session ? session.currentIndex >= total - 1 : false

  const observationCount = useMemo(
    () => session?.events.filter((event) => event.type === 'observation').length ?? 0,
    [session],
  )
  const anomalyCount = useMemo(
    () => session?.events.filter((event) => event.type === 'anomaly').length ?? 0,
    [session],
  )

  const commit = useCallback((next: Session) => {
    sessionRef.current = next
    setSession(next)
  }, [])

  const respond = useCallback(
    (speech: string, display?: string) => {
      setFeedback(display ?? speech)
      void speak(speech)
    },
    [speak],
  )

  // 持久化进行中的实验，刷新后可恢复
  useEffect(() => {
    if (session && session.status === 'active') saveActiveSession(session)
  }, [session])

  useEffect(() => {
    const timerId = window.setInterval(() => setNow(Date.now()), 250)
    const unlockAudio = () => primeAudio()
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    primeAudio()
    return () => {
      window.clearInterval(timerId)
      window.removeEventListener('pointerdown', unlockAudio)
    }
  }, [])

  // 进入页面：播报开场并请求麦克风授权
  useEffect(() => {
    const current = sessionRef.current
    if (!current) return
    const currentStep = current.experiment.steps[current.currentIndex]
    if (!currentStep) return
    primeAudio()
    if (initial.resumed) {
      const timerPart = current.timer
        ? current.timer.status === 'completed'
          ? '本步计时已结束。'
          : `本步计时还剩约 ${Math.ceil(remainingMs(current.timer, Date.now()) / 1000)} 秒。`
        : ''
      setFeedback(`已恢复实验：第 ${current.currentIndex + 1} 步 · ${currentStep.title}`)
      void speak(
        `已恢复实验。当前是第 ${current.currentIndex + 1} 步，共 ${
          current.experiment.steps.length
        } 步。${currentStep.title}。${timerPart}`,
      )
    } else {
      setFeedback('实验已开始，正在播报第 1 步。')
      void speak(
        `实验开始。共 ${current.experiment.steps.length} 步。${stepAnnouncement(
          currentStep,
          0,
          current.experiment.steps.length,
        )}`,
      )
    }
    startListening()
    return () => {
      stopListening()
    }
    // 仅在进入实验页时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const completeTimer = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentTimer = current.timer
    if (!currentTimer || currentTimer.status !== 'running') return
    const finishedAt = Date.now()
    const stepNo = currentTimer.stepIndex + 1
    commit({
      ...current,
      timer: { ...currentTimer, status: 'completed', endsAt: null, remainingMs: 0 },
      stepLogs: current.stepLogs.map((log) =>
        log.index === currentTimer.stepIndex
          ? { ...log, timerStatus: 'completed', timerRemainingMs: 0, lastActiveAt: finishedAt }
          : log,
      ),
      events: [...current.events, makeEvent('timer-complete', currentTimer.stepIndex, '计时结束', finishedAt)],
    })
    playTimerChime()
    respond(
      `第 ${stepNo} 步计时结束。请完成本步操作，然后说下一步。`,
      `第 ${stepNo} 步计时结束 · 等待你确认后再进入下一步`,
    )
  }, [commit, respond])

  // 基于绝对时间戳判断倒计时结束，避免页面切换造成误差
  useEffect(() => {
    if (!session || session.status !== 'active') return
    if (!session.timer || session.timer.status !== 'running' || !session.timer.endsAt) return
    if (now >= session.timer.endsAt) completeTimer()
  }, [now, session, completeTimer])

  const goToStep = useCallback(
    (index: number, mode: 'next' | 'prev') => {
      const current = sessionRef.current
      if (!current || current.status !== 'active') return
      const next = enterStep(current, index, mode)
      commit(next)
      pendingEndRef.current = false
      setPendingEnd(false)
      const nextStep = next.experiment.steps[index]
      setFeedback(`第 ${index + 1} 步 · ${nextStep.title}`)
      void speak(stepAnnouncement(nextStep, index, next.experiment.steps.length))
    },
    [commit, speak],
  )

  const goNext = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    if (current.currentIndex >= current.experiment.steps.length - 1) {
      respond(
        '已经是最后一步。确认操作完成后，请说结束实验。',
        '已是最后一步 · 可以说“结束实验”',
      )
      return
    }
    goToStep(current.currentIndex + 1, 'next')
  }, [goToStep, respond])

  const goPrev = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    if (current.currentIndex <= 0) {
      respond('已经是第一步。', '已经是第一步')
      return
    }
    goToStep(current.currentIndex - 1, 'prev')
  }, [goToStep, respond])

  const repeatStep = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentStep = current.experiment.steps[current.currentIndex]
    if (!currentStep) return
    setFeedback('正在重复播报本步骤。')
    void speak(stepAnnouncement(currentStep, current.currentIndex, current.experiment.steps.length))
  }, [speak])

  const pauseTimer = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentTimer = current.timer
    if (!currentTimer) {
      respond('当前步骤没有计时要求。', '本步无计时')
      return
    }
    if (currentTimer.status === 'completed') {
      respond('本步计时已经结束，可以直接进行下一步。', '本步计时已结束')
      return
    }
    if (currentTimer.status !== 'running' || !currentTimer.endsAt) {
      respond('计时当前不在运行状态。', '计时未在运行')
      return
    }
    const at = Date.now()
    const remain = Math.max(0, currentTimer.endsAt - at)
    commit({
      ...current,
      timer: { ...currentTimer, status: 'paused', endsAt: null, remainingMs: remain },
      stepLogs: current.stepLogs.map((log) =>
        log.index === currentTimer.stepIndex
          ? { ...log, timerStatus: 'paused', timerRemainingMs: remain, lastActiveAt: at }
          : log,
      ),
      events: [...current.events, makeEvent('timer-pause', currentTimer.stepIndex, '计时暂停', at)],
    })
    const seconds = Math.ceil(remain / 1000)
    respond(`计时已暂停，剩余 ${seconds} 秒。`, `计时已暂停 · 剩余 ${seconds} 秒`)
  }, [commit, respond])

  const resumeTimer = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentTimer = current.timer
    if (!currentTimer) {
      respond('当前步骤没有计时要求。', '本步无计时')
      return
    }
    if (currentTimer.status === 'completed') {
      respond('本步计时已经结束。如需重新计时，可以说开始计时。', '本步计时已结束')
      return
    }
    if (currentTimer.status === 'running') {
      const seconds = Math.ceil(remainingMs(currentTimer, Date.now()) / 1000)
      respond(`计时正在进行中，还剩 ${seconds} 秒。`, `计时进行中 · 剩余 ${seconds} 秒`)
      return
    }
    const at = Date.now()
    const remain = currentTimer.remainingMs
    commit({
      ...current,
      timer: { ...currentTimer, status: 'running', endsAt: at + remain, remainingMs: remain },
      stepLogs: current.stepLogs.map((log) =>
        log.index === currentTimer.stepIndex
          ? { ...log, timerStatus: 'running', timerRemainingMs: remain, lastActiveAt: at }
          : log,
      ),
      events: [...current.events, makeEvent('timer-resume', currentTimer.stepIndex, '继续计时', at)],
    })
    respond(`继续计时，剩余 ${Math.ceil(remain / 1000)} 秒。`, '已继续计时')
  }, [commit, respond])

  const startTimer = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentStep = current.experiment.steps[current.currentIndex]
    if (!currentStep?.durationSec) {
      respond('当前步骤没有设置计时要求。', '本步无计时')
      return
    }
    if (current.timer?.status === 'running') {
      const seconds = Math.ceil(remainingMs(current.timer, Date.now()) / 1000)
      respond(`计时正在进行中，还剩 ${seconds} 秒。`, `计时进行中 · 剩余 ${seconds} 秒`)
      return
    }
    if (current.timer?.status === 'paused') {
      resumeTimer()
      return
    }
    const at = Date.now()
    const durationMs = currentStep.durationSec * 1000
    commit({
      ...current,
      timer: {
        stepIndex: current.currentIndex,
        durationSec: currentStep.durationSec,
        endsAt: at + durationMs,
        remainingMs: durationMs,
        status: 'running',
      },
      stepLogs: current.stepLogs.map((log) =>
        log.index === current.currentIndex
          ? {
              ...log,
              timerPlannedSec: currentStep.durationSec,
              timerStatus: 'running',
              timerRemainingMs: durationMs,
              lastActiveAt: at,
            }
          : log,
      ),
      events: [
        ...current.events,
        makeEvent('timer-start', current.currentIndex, `计时 ${currentStep.durationSec} 秒`, at),
      ],
    })
    respond('计时开始。', `计时开始 · ${currentStep.durationSec} 秒`)
  }, [commit, respond, resumeTimer])

  const queryTimer = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const currentStep = current.experiment.steps[current.currentIndex]
    if (!current.timer) {
      respond(
        currentStep?.durationSec ? '本步骤尚未开始计时。' : '当前步骤没有计时要求。',
        currentStep?.durationSec ? '本步尚未开始计时' : '本步无计时',
      )
      return
    }
    if (current.timer.status === 'completed') {
      respond('本步计时已经结束。', '本步计时已结束')
      return
    }
    const seconds = Math.ceil(remainingMs(current.timer, Date.now()) / 1000)
    if (current.timer.status === 'paused') {
      respond(`计时已暂停，还剩 ${seconds} 秒。`, `计时已暂停 · 剩余 ${seconds} 秒`)
    } else {
      respond(`本步还剩 ${seconds} 秒。`, `本步还剩 ${seconds} 秒`)
    }
  }, [respond])

  const addRecord = useCallback(
    (kind: 'observation' | 'anomaly', rawText: string) => {
      const current = sessionRef.current
      if (!current || current.status !== 'active') return null
      const text = rawText.trim()
      if (!text) {
        respond(
          '没有识别到要记录的内容。请再说一次，例如：记录异常，B 组样品出现明显浑浊。',
          '未识别到记录内容，请重新描述',
        )
        return null
      }
      const at = Date.now()
      const stepIndex = current.currentIndex
      const event = makeEvent(kind, stepIndex, text, at)
      commit({
        ...current,
        events: [...current.events, event],
        stepLogs: current.stepLogs.map((log) =>
          log.index === stepIndex ? { ...log, lastActiveAt: at } : log,
        ),
      })
      playSoftBlip()
      setRecordCard(event)
      setLastRecord(event)
      if (kind === 'anomaly') {
        respond('已记录异常。', '已记录异常 · 原始描述与时间已保存')
      } else {
        respond('已记录现象。', '已记录现象 · 原始描述与时间已保存')
      }
      return event
    },
    [commit, respond],
  )

  const undoRecord = useCallback(() => {
    const current = sessionRef.current
    if (!current || !lastRecord) return
    commit({
      ...current,
      events: current.events.filter((event) => event.id !== lastRecord.id),
    })
    setLastRecord(null)
    setRecordCard(null)
    playSoftBlip()
    respond('已撤销上一条记录。', '已撤销上一条记录')
  }, [commit, lastRecord, respond])

  const openRecordComposer = useCallback(
    (kind: 'observation' | 'anomaly') => {
      setRecordMode(kind)
      setRecordDraft('')
      setFeedback(
        kind === 'anomaly'
          ? '请描述异常情况，例如：B 组出现细小沉淀。'
          : '请描述观察到的现象，例如：A 组颜色略深。',
      )
      startListening()
      window.setTimeout(() => recordInputRef.current?.focus(), 120)
    },
    [startListening],
  )

  const submitRecordComposer = useCallback(
    (event: FormEvent) => {
      event.preventDefault()
      if (!recordMode) return
      const saved = addRecord(recordMode, recordDraft)
      if (saved) {
        setRecordMode(null)
        setRecordDraft('')
        startListening()
      }
    },
    [addRecord, recordDraft, recordMode, startListening],
  )

  // 结构化记录卡片停留 2 秒后自动消失
  useEffect(() => {
    if (!recordCard) return
    const timerId = window.setTimeout(() => setRecordCard(null), 2000)
    return () => window.clearTimeout(timerId)
  }, [recordCard])

  const requestEnd = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    if (pendingEndRef.current) {
      respond('正在等待结束确认，请说确认结束或取消结束。', '等待确认：确认结束 / 取消结束')
      return
    }
    pendingEndRef.current = true
    setPendingEnd(true)
    respond(
      '即将结束实验并生成实验记录。请说确认结束，或取消结束。',
      '等待语音确认：说“确认结束”或“取消结束”',
    )
  }, [respond])

  const cancelEnd = useCallback(() => {
    pendingEndRef.current = false
    setPendingEnd(false)
    respond('已取消结束，继续实验。', '已取消结束，继续当前实验')
  }, [respond])

  const confirmEnd = useCallback(() => {
    const current = sessionRef.current
    if (!current || current.status !== 'active') return
    const at = Date.now()
    const settled = settleForFinish(current, at)
    const finished: Session = {
      ...settled,
      status: 'finished',
      endedAt: at,
      events: [...settled.events, makeEvent('end', settled.currentIndex, '实验结束', at)],
    }
    const record = buildRecord(finished)
    finished.recordId = record.id
    saveRecord(record)
    clearActiveSession()
    commit(finished)
    pendingEndRef.current = false
    setPendingEnd(false)
    stopListening()
    setFeedback('实验已结束，实验记录已生成。')
    void speak('实验已结束，实验记录已生成。')
    navigate(`/record/${record.id}?fresh=1`)
  }, [commit, navigate, speak, stopListening])

  const handleCommand = useCallback(
    (raw: string) => {
      const current = sessionRef.current
      if (!current || current.status !== 'active') return
      const key = compactSpeech(raw)
      if (key) {
        const last = lastExecutedRef.current
        if (last.key === key && Date.now() - last.at < 1800) return
        lastExecutedRef.current = { key, at: Date.now() }
      }
      const command = parseCommand(raw)

      if (pendingEndRef.current) {
        if (command.type === 'confirm-end') {
          confirmEnd()
        } else if (command.type === 'cancel-end') {
          cancelEnd()
        } else if (command.type === 'help') {
          setHelpOpen(true)
        } else {
          respond(
            '请先完成结束确认：说确认结束，或取消结束。',
            '等待确认：请说“确认结束”或“取消结束”',
          )
        }
        return
      }

      switch (command.type) {
        case 'next':
          goNext()
          break
        case 'prev':
          goPrev()
          break
        case 'repeat':
          repeatStep()
          break
        case 'timer-start':
          startTimer()
          break
        case 'timer-pause':
          pauseTimer()
          break
        case 'timer-resume':
          resumeTimer()
          break
        case 'timer-query':
          queryTimer()
          break
        case 'observe':
          addRecord('observation', command.text)
          break
        case 'anomaly':
          addRecord('anomaly', command.text)
          break
        case 'end':
          requestEnd()
          break
        case 'confirm-end':
          respond('当前没有待确认的结束操作。如需结束，请先说结束实验。', '没有待确认的结束操作')
          break
        case 'cancel-end':
          respond('当前没有待确认的结束操作。', '没有待确认的结束操作')
          break
        case 'stop':
          voice.stopSpeaking()
          startListening()
          setFeedback('已停止播报，正在重新聆听。')
          break
        case 'help':
          setHelpOpen(true)
          break
        case 'none': {
          // 本地高频指令优先；匹配不到时，配置了对话模型才交给 AI 理解自然语言
          if (!ai.isConfigured) {
            setFeedback(
              '本地模式：没有匹配到常用指令。可以说“下一步”“还剩多久”“记录异常”或“结束实验”。',
            )
            break
          }
          if (understandingRef.current) break
          understandingRef.current = true
          setUnderstanding(true)
          void requestCommandInterpretation({
            text: raw,
            stepTitle: step?.title,
            apiKey: ai.apiKey,
            providerId: ai.chat.providerId,
            baseUrl: ai.chat.baseUrl,
            modelId: ai.chat.modelId,
          })
            .then((result) => {
              switch (result.action) {
                case 'next':
                  goNext()
                  break
                case 'prev':
                  goPrev()
                  break
                case 'repeat':
                  repeatStep()
                  break
                case 'timer-start':
                  startTimer()
                  break
                case 'timer-pause':
                  pauseTimer()
                  break
                case 'timer-resume':
                  resumeTimer()
                  break
                case 'timer-query':
                  queryTimer()
                  break
                case 'stop':
                  voice.stopSpeaking()
                  startListening()
                  break
                case 'observe':
                  addRecord('observation', result.text || raw)
                  break
                case 'anomaly':
                  addRecord('anomaly', result.text || raw)
                  break
                case 'end':
                  requestEnd()
                  break
                case 'help':
                  setHelpOpen(true)
                  break
                default:
                  setFeedback('没有理解这条指令，可以换一种说法，或使用底部按钮。')
              }
            })
            .catch(() => {
              setFeedback('AI 理解失败，已保留本地模式。可以使用按钮或换一种说法。')
            })
            .finally(() => {
              understandingRef.current = false
              setUnderstanding(false)
            })
          break
        }
      }
    },
    [
      addRecord,
      ai,
      cancelEnd,
      confirmEnd,
      goNext,
      goPrev,
      pauseTimer,
      queryTimer,
      repeatStep,
      requestEnd,
      respond,
      resumeTimer,
      startListening,
      startTimer,
      step?.title,
      voice,
    ],
  )

  useEffect(() => {
    commandHandlerRef.current = handleCommand
  }, [handleCommand])

  // 实时中间结果：停顿约 600ms 后先执行高频本地指令，不等浏览器最终结果
  useEffect(() => {
    const text = voice.interim.trim()
    if (!text || voice.state !== 'listening') return
    const timerId = window.setTimeout(() => {
      const command = parseCommand(text)
      const fastTypes = [
        'next',
        'prev',
        'repeat',
        'timer-start',
        'timer-pause',
        'timer-resume',
        'timer-query',
        'stop',
      ] as const
      const isFast = (fastTypes as readonly string[]).includes(command.type)
      const isRecordWithText =
        (command.type === 'observe' || command.type === 'anomaly') && command.text.trim().length >= 2
      if (isFast || isRecordWithText) {
        commandHandlerRef.current(text)
      }
    }, 600)
    return () => window.clearTimeout(timerId)
  }, [voice.interim, voice.state])

  const runTypedCommand = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setTypedEcho(trimmed)
    handleCommand(trimmed)
  }

  const handleTypedSubmit = (event: FormEvent) => {
    event.preventDefault()
    runTypedCommand(input)
    setInput('')
  }

  const handleEndTypedSubmit = (event: FormEvent) => {
    event.preventDefault()
    runTypedCommand(endInput)
    setEndInput('')
  }

  const toggleMic = () => {
    if (voice.state === 'listening' || voice.state === 'connecting') {
      stopListening()
      setFeedback('语音监听已暂停，可以随时手动恢复。')
    } else if (voice.state === 'error') {
      voice.retryConnection()
      setFeedback('正在重新连接麦克风…')
    } else {
      startListening()
      setFeedback('正在连接麦克风，请在浏览器提示中允许使用麦克风。')
    }
  }

  const useButtonsInstead = () => {
    stopListening()
    setFeedback('已切换到按钮模式。可用大按钮进入下一步、记录现象或记录异常。')
    window.setTimeout(() => {
      document.getElementById('manual-controls')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      commandInputRef.current?.focus()
    }, 80)
  }

  const handleLeave = () => {
    stopListening()
    window.speechSynthesis?.cancel()
    navigate('/')
  }

  const speechIssue = useMemo(() => {
    if (!voice.supportedRecognition) {
      return '当前浏览器不支持语音识别。你仍可使用底部文字指令完成全部操作，步骤、计时与记录功能不受影响。'
    }
    if (!voice.secureContext) {
      return '当前页面不是 HTTPS 或 localhost，麦克风可能被浏览器禁用。请使用 HTTPS 访问，或直接使用文字指令。'
    }
    if (voice.state === 'error') {
      return voice.error || '语音连接失败，请检查麦克风权限和网络后重试。'
    }
    if (voice.denied) {
      return '麦克风权限被拒绝。可在浏览器地址栏重新允许麦克风，或直接使用按钮继续实验。'
    }
    return null
  }, [
    voice.denied,
    voice.error,
    voice.state,
    voice.supportedRecognition,
    voice.secureContext,
  ])

  // 波形只在真正聆听时播放
  const waveState: WaveState = !voice.supportedRecognition
    ? 'unsupported'
    : voice.state === 'listening'
      ? 'listening'
      : 'paused'

  const modeLabel =
    voice.recognitionMode === 'cloud'
      ? '云端识别'
      : voice.recognitionMode === 'browser'
        ? '浏览器识别'
        : '识别不可用'

  const statusText =
    voice.state === 'unsupported'
      ? '语音识别不可用 · 使用按钮或文字指令'
      : voice.state === 'speaking'
        ? '正在播报 · 说“停”可打断'
        : voice.state === 'connecting'
          ? '正在连接语音…'
          : voice.state === 'listening'
            ? `正在聆听 · ${modeLabel}`
            : voice.state === 'error'
              ? '语音连接失败'
              : `语音已暂停 · ${modeLabel}`

  const liveText = understanding
    ? '理解中…'
    : voice.interim
      ? voice.interim
      : typedEcho
        ? typedEcho
        : voice.state === 'listening'
          ? '请直接说出指令…'
          : voice.state === 'connecting'
            ? '正在请求麦克风权限，请稍候…'
            : voice.state === 'speaking'
              ? '正在播报本步内容'
              : voice.state === 'error'
                ? '连接失败，可一键重试或改用按钮'
                : voice.state === 'paused'
                  ? `语音已暂停，可使用按钮或文字指令 · ${modeLabel}`
                  : '请使用按钮或文字指令'

  const timerStatusLabel = !timer
    ? '无计时'
    : timer.status === 'running'
      ? '计时中'
      : timer.status === 'paused'
        ? '已暂停'
        : '已结束'

  if (!experiment || !session || !step) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-deep px-6 text-center text-ice">
        <p className="font-mono text-xs uppercase tracking-[0.28em] text-aqua/60">404 / Not found</p>
        <h1 className="text-2xl font-semibold">没有找到这个实验</h1>
        <p className="max-w-sm text-sm leading-relaxed text-ice/50">
          实验流程可能已被删除。请返回首页重新选择或创建实验。
        </p>
        <Link to="/" className="btn-dark-primary mt-2">
          返回首页
        </Link>
      </div>
    )
  }

  const renderTimerCard = (compact = false) => (
    <div className="rounded-2xl border border-edge bg-panel/35 p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-[11px] tracking-[0.18em] text-ice/40">
          <Timer size={13} />
          计时
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] tracking-wide ${
            !timer
              ? 'bg-white/5 text-ice/35'
              : timer.status === 'running'
                ? 'bg-aqua/10 text-aqua'
                : timer.status === 'paused'
                  ? 'bg-white/10 text-ice/55'
                  : 'bg-amber/10 text-amber'
          }`}
        >
          {timerStatusLabel}
        </span>
      </div>

      <div
        className={`mt-4 ${
          compact ? `mx-auto w-full ${timer ? 'max-w-[250px]' : 'max-w-[190px]'}` : ''
        }`}
      >
        <CountdownRing
          remainingMs={remaining}
          totalMs={timerTotalMs}
          status={ringStatus}
          plannedSec={timer?.durationSec}
        />
      </div>

      <div className="mt-2">
        {!timer ? (
          <p className="rounded-xl border border-dashed border-edge px-4 py-3 text-center text-xs leading-relaxed text-ice/35">
            本步骤没有计时要求，按实验节奏操作即可。
          </p>
        ) : timer.status === 'running' ? (
          <button type="button" onClick={pauseTimer} className="btn-dark h-12 w-full text-sm">
            <Pause size={16} />
            暂停计时
          </button>
        ) : timer.status === 'paused' ? (
          <button
            type="button"
            onClick={resumeTimer}
            className="btn-dark-primary h-12 w-full text-sm"
          >
            <Play size={16} fill="currentColor" />
            继续计时
          </button>
        ) : (
          <button type="button" onClick={startTimer} className="btn-dark h-12 w-full text-sm">
            <RotateCcw size={16} />
            重新计时
          </button>
        )}
      </div>

      <p className="mt-3 text-center text-[11px] leading-relaxed text-ice/30">
        倒计时使用真实时间戳计算，切换页面也不会产生误差。
      </p>
    </div>
  )

  return (
    <div className="session-scope min-h-dvh bg-deep text-ice">
      <header className="sticky top-0 z-20 border-b border-edge/60 bg-deep/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex h-16 items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setLeaveOpen(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-2 text-xs text-ice/50 transition hover:bg-white/5 hover:text-ice"
            >
              <ArrowLeft size={17} />
              <span className="hidden sm:inline">退出</span>
            </button>

            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-[14px] font-medium text-ice">{session.experiment.name}</p>
              <p className="mt-0.5 whitespace-nowrap font-mono text-[10px] tracking-[0.18em] text-ice/35">
                步骤 {session.currentIndex + 1} / {total}
                <span className="hidden sm:inline"> · 已记录 {observationCount + anomalyCount} 条</span>
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setRecordOpen(true)}
                aria-label="查看实时实验记录"
                className="relative flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs text-ice/55 transition hover:bg-white/5 hover:text-ice"
              >
                <ClipboardList size={17} />
                <span className="hidden sm:inline">查看记录</span>
                {(observationCount + anomalyCount) > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-aqua px-1 font-mono text-[10px] text-deep">
                    {observationCount + anomalyCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                aria-label="语音指令帮助"
                className="flex h-9 w-9 items-center justify-center rounded-full text-ice/55 transition hover:bg-white/5 hover:text-ice"
              >
                <CircleHelp size={17} />
              </button>
              <button
                type="button"
                onClick={requestEnd}
                className="ml-1 flex h-9 items-center gap-1.5 rounded-full border border-coral/30 px-3 text-xs text-coral/90 transition hover:bg-coral/10"
              >
                <Flag size={14} />
                结束
              </button>
            </div>
          </div>

          <div className="flex gap-1 pb-3">
            {session.experiment.steps.map((item, index) => (
              <span
                key={item.id}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  index < session.currentIndex
                    ? 'bg-aqua/40'
                    : index === session.currentIndex
                      ? 'bg-aqua'
                      : 'bg-edge/70'
                }`}
              />
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-[280px] pt-7 sm:px-8 sm:pt-10 lg:pb-48 lg:pt-12">
        {speechIssue && (
          <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber/30 bg-amber/[0.09] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-[13px] leading-relaxed text-amber sm:text-sm">
              <Info size={15} className="mt-0.5 shrink-0" />
              {speechIssue}
            </p>
            {voice.supportedRecognition && (
              <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={voice.retryConnection}
                  className="rounded-full border border-amber/40 bg-amber/[0.06] px-3.5 py-2 text-xs font-medium text-amber transition hover:bg-amber/15"
                >
                  一键重试
                </button>
                <button
                  type="button"
                  onClick={useButtonsInstead}
                  className="rounded-full border border-ice/20 px-3.5 py-2 text-xs text-ice/70 transition hover:bg-ice/5"
                >
                  改用按钮
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_390px] lg:gap-14">
          <section className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-md border border-aqua/30 bg-aqua/[0.08] px-2.5 py-1 font-mono text-[10px] tracking-[0.18em] text-aqua">
                STEP {String(session.currentIndex + 1).padStart(2, '0')}
              </span>
              <span className="text-[11px] tracking-wide text-ice/35">
                共 {total} 步 · 实时记录 {observationCount + anomalyCount} 条
              </span>
              {timer && (
                <span className="inline-flex items-center gap-1 text-[11px] text-ice/40">
                  <Timer size={12} />
                  {timer.status === 'running'
                    ? `计时 ${timer.durationSec} 秒`
                    : timer.status === 'paused'
                      ? '计时已暂停'
                      : '计时已结束'}
                </span>
              )}
            </div>

            <h1 className="mt-5 text-[32px] font-semibold leading-[1.2] tracking-tight text-ice sm:text-[42px] lg:text-[50px]">
              {step.title}
            </h1>
            {step.detail && (
              <p className="mt-5 max-w-2xl text-[17px] leading-8 text-ice/60 sm:text-lg sm:leading-9">
                {step.detail}
              </p>
            )}
            {step.cautions && (
              <div className="mt-4 flex max-w-2xl items-start gap-2.5 rounded-lg border border-amber/25 bg-amber/[0.07] px-3.5 py-3">
                <ShieldAlert size={15} className="mt-0.5 shrink-0 text-amber" />
                <p className="text-[13px] leading-relaxed text-amber/85">{step.cautions}</p>
              </div>
            )}

            {timer?.status === 'completed' && (
              <div className="mt-7 flex flex-col gap-4 rounded-xl border border-amber/30 bg-amber/[0.08] px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <BellRing size={18} className="mt-0.5 shrink-0 text-amber" />
                  <div>
                    <p className="text-sm font-medium text-amber">计时结束，可以进入下一步（可跳过）</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-amber/75">
                      系统不会自动跳转。你可以直接进入下一步，或说“下一步”。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={isLastStep ? requestEnd : goNext}
                  className="btn shrink-0 self-start bg-amber px-4 py-2.5 text-xs text-deep hover:brightness-105 sm:self-auto"
                >
                  {isLastStep ? '整理并结束' : '进入下一步'}
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {/* 移动端把计时环放在步骤内容之后，保证远距离可读 */}
            <div className="mt-6 lg:hidden">{renderTimerCard(true)}</div>

            <div className="mt-7 flex items-start gap-3 rounded-xl border border-aqua/15 bg-aqua/[0.05] px-4 py-3.5">
              <Volume2 size={16} className="mt-0.5 shrink-0 text-aqua" />
              <div className="min-w-0">
                <p className="text-[11px] tracking-[0.16em] text-aqua/60">助手反馈</p>
                <p className="mt-1 break-words text-[14px] leading-relaxed text-aqua-soft/90">
                  {feedback}
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => openRecordComposer('anomaly')}
                className="flex h-14 items-center justify-center gap-2 rounded-xl border border-amber/35 bg-amber/[0.09] px-3 text-[14px] font-medium text-amber transition hover:bg-amber/15"
              >
                <ShieldAlert size={18} />
                记录异常
              </button>
              <button
                type="button"
                onClick={() => openRecordComposer('observation')}
                className="flex h-14 items-center justify-center gap-2 rounded-xl border border-aqua/35 bg-aqua/[0.09] px-3 text-[14px] font-medium text-aqua transition hover:bg-aqua/15"
              >
                <Eye size={18} />
                记录现象
              </button>
            </div>

            {recordMode && (
              <form
                onSubmit={submitRecordComposer}
                className={`mt-3 rounded-xl border p-3.5 ${
                  recordMode === 'anomaly'
                    ? 'border-amber/35 bg-amber/[0.06]'
                    : 'border-aqua/35 bg-aqua/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-[13px] font-medium ${recordMode === 'anomaly' ? 'text-amber' : 'text-aqua'}`}>
                    {recordMode === 'anomaly' ? '记录异常 · 正在聆听或直接输入' : '记录现象 · 正在聆听或直接输入'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordMode(null)
                      setRecordDraft('')
                    }}
                    className="text-[12px] text-ice/40 hover:text-ice"
                  >
                    取消
                  </button>
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    ref={recordInputRef}
                    value={recordDraft}
                    onChange={(event) => setRecordDraft(event.target.value)}
                    placeholder={recordMode === 'anomaly' ? '描述异常，例如 B 组出现细小沉淀' : '描述现象，例如 A 组颜色略深'}
                    className="min-w-0 flex-1 rounded-lg border border-ice/15 bg-deep/60 px-3 py-2.5 text-[14px] text-ice placeholder:text-ice/25 focus:border-aqua/40 focus:outline-none"
                  />
                  <button type="submit" className="btn-dark-primary shrink-0 px-4 text-[13px]">
                    保存
                  </button>
                </div>
              </form>
            )}

            {lastRecord && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ice/10 bg-white/[0.02] px-3 py-2">
                <p className="text-[12px] text-ice/45">
                  最近记录：{lastRecord.type === 'anomaly' ? '异常' : '现象'} · {lastRecord.text}
                </p>
                <button
                  type="button"
                  onClick={undoRecord}
                  className="inline-flex items-center gap-1 rounded-full border border-ice/15 px-2.5 py-1 text-[12px] text-ice/60 hover:text-ice"
                >
                  <Undo2 size={12} />
                  撤销
                </button>
              </div>
            )}

            <div id="manual-controls" className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
              <button
                type="button"
                onClick={goPrev}
                disabled={session.currentIndex === 0}
                className="btn-dark h-14 px-2 text-[14px] sm:px-4"
              >
                <ChevronLeft size={17} />
                上一步
              </button>
              <button type="button" onClick={repeatStep} className="btn-dark h-14 px-2 text-[14px] sm:px-4">
                <RotateCcw size={16} />
                重复播报
              </button>
              <button
                type="button"
                onClick={isLastStep ? requestEnd : goNext}
                className={`h-14 px-2 text-[14px] sm:col-span-1 sm:px-4 ${
                  timer?.status === 'completed' ? 'btn-dark' : 'btn-dark-primary'
                } col-span-2 sm:col-auto`}
              >
                {isLastStep ? (
                  <>
                    <Flag size={16} />
                    结束实验
                  </>
                ) : (
                  <>
                    下一步
                    <ChevronRight size={17} />
                  </>
                )}
              </button>
            </div>

            <p className="mt-4 flex items-center gap-2 text-[12px] leading-relaxed text-ice/40">
              <CheckCircle2 size={12} className="shrink-0" />
              所有手动按钮与语音指令等效。播报时可直接说“停”打断并继续聆听。
            </p>
          </section>

          <aside className="hidden lg:sticky lg:top-28 lg:block lg:self-start">
            {renderTimerCard()}

            <div className="mt-4 rounded-xl border border-edge/70 px-4 py-3">
              <p className="text-[11px] leading-relaxed text-ice/30">
                本工具仅用于实验流程辅助与记录，不能替代实验室安全规范、正式操作规程及指导教师的监督。
              </p>
            </div>
          </aside>
        </div>
      </main>

      {recordCard && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-5">
          <div
            className={`pointer-events-auto w-full max-w-sm rounded-2xl border p-5 shadow-instrument animate-rise ${
              recordCard.type === 'anomaly'
                ? 'border-amber/40 bg-[#2A2418]/95'
                : 'border-aqua/35 bg-[#122B33]/95'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                  recordCard.type === 'anomaly'
                    ? 'bg-amber/15 text-amber'
                    : 'bg-aqua/15 text-aqua'
                }`}
              >
                {recordCard.type === 'anomaly' ? <ShieldAlert size={13} /> : <Eye size={13} />}
                {recordCard.type === 'anomaly' ? '异常记录' : '现象记录'}
              </span>
              <span className="font-mono text-[12px] text-ice/45">
                {formatClock(recordCard.at)}
              </span>
            </div>
            <p className="mt-3 text-[12px] text-ice/45">
              第 {(recordCard.stepIndex ?? 0) + 1} 步 ·{' '}
              {session.experiment.steps[recordCard.stepIndex ?? 0]?.title || '当前步骤'}
            </p>
            <p className="mt-2 break-words text-[16px] leading-relaxed text-ice">
              {recordCard.text}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecordCard(null)}
                className="rounded-full border border-ice/15 px-3 py-1.5 text-[12px] text-ice/60"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={undoRecord}
                className="inline-flex items-center gap-1 rounded-full border border-amber/35 bg-amber/10 px-3 py-1.5 text-[12px] text-amber"
              >
                <Undo2 size={12} />
                撤销
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 底部语音坞 */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-edge/80 bg-abyss/95 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 pb-safe pt-3 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={
                voice.state === 'listening'
                  ? '暂停语音监听'
                  : voice.state === 'error'
                    ? '重试语音连接'
                    : '开启语音监听'
              }
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition ${
                voice.state === 'listening'
                  ? 'border-aqua/40 bg-aqua text-deep animate-pulseRing'
                  : voice.state === 'error'
                    ? 'border-coral/40 bg-coral/10 text-coral'
                    : 'border-edge bg-panel text-ice/60 hover:text-ice'
              }`}
            >
              {voice.state === 'connecting' ? (
                <Loader2 size={19} className="animate-spin" />
              ) : voice.state === 'speaking' ? (
                <Volume2 size={19} />
              ) : voice.state === 'error' ? (
                <MicOff size={19} />
              ) : voice.listening ? (
                <Mic size={19} />
              ) : (
                <MicOff size={19} />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    voice.state === 'listening'
                      ? 'animate-breathe bg-aqua'
                      : voice.state === 'error'
                        ? 'bg-coral'
                        : voice.state === 'speaking'
                          ? 'bg-aqua-soft'
                          : voice.state === 'connecting'
                            ? 'bg-amber'
                            : 'bg-ice/30'
                  }`}
                />
                <p className="truncate text-[14px] font-medium tracking-wide text-ice/80">
                  {statusText}
                </p>
              </div>
              <p
                className={`mt-1 truncate text-[15px] ${
                  voice.interim || understanding ? 'italic text-aqua-soft' : 'text-ice/85'
                }`}
              >
                {liveText}
              </p>
            </div>

            <div className="shrink-0 sm:hidden">
              {waveState === 'listening' ? (
                <VoiceWave state="listening" bars={10} className="h-7" />
              ) : (
                <span className="block h-7 w-[70px]" aria-hidden="true" />
              )}
            </div>
            <div className="hidden shrink-0 sm:block">
              {waveState === 'listening' ? (
                <VoiceWave state="listening" bars={20} />
              ) : (
                <span className="block h-9 w-[140px]" aria-hidden="true" />
              )}
            </div>
          </div>

          <form onSubmit={handleTypedSubmit} className="mt-2.5 flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-edge bg-deep/60 px-4 py-2">
              <Keyboard size={15} className="shrink-0 text-ice/30" />
              <input
                ref={commandInputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="文字指令：下一步 / 还剩多久 / 记录异常，B组浑浊"
                aria-label="输入文字指令"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-ice placeholder:text-ice/30 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="发送文字指令"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-aqua text-deep transition hover:bg-aqua-soft disabled:opacity-30"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      </div>

      {/* 结束确认浮层 */}
      {pendingEnd && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-deep/85 px-5 backdrop-blur-sm">
          <div className="w-full max-w-md animate-rise rounded-2xl border border-amber/30 bg-abyss p-6 shadow-instrument">
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-amber/70">
              Confirm finish
            </p>
            <h2 className="mt-2 text-xl font-semibold text-ice">实验已完成了吗？</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ice/50">
              确认后将停止当前步骤并依据真实操作时间轴生成实验记录。未记录的数据会明确标注为“未记录”。
            </p>

            <div className="mt-5 rounded-xl border border-edge bg-deep/40 px-4 py-3">
              {waveState === 'listening' ? (
                <VoiceWave state="listening" bars={22} />
              ) : (
                <div className="h-9" aria-hidden="true" />
              )}
              <p className="mt-2 text-center text-[11px] text-ice/40">
                请说“确认结束”或“取消结束”
              </p>
              {voice.lastHeard && (
                <p className="mt-1 truncate text-center text-xs text-aqua-soft/80">
                  听到：{voice.lastHeard}
                </p>
              )}
            </div>

            <form onSubmit={handleEndTypedSubmit} className="mt-3 flex items-center gap-2">
              <input
                value={endInput}
                onChange={(event) => setEndInput(event.target.value)}
                placeholder="也可以输入：确认结束"
                aria-label="输入结束确认指令"
                className="min-w-0 flex-1 rounded-full border border-edge bg-deep/60 px-4 py-2.5 text-[13px] text-ice placeholder:text-ice/25 focus:border-aqua/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!endInput.trim()}
                aria-label="发送结束确认指令"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-aqua text-deep disabled:opacity-30"
              >
                <Send size={14} />
              </button>
            </form>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={cancelEnd} className="btn-dark h-12 text-sm">
                取消结束
              </button>
              <button
                type="button"
                onClick={confirmEnd}
                className="btn h-12 bg-amber text-sm text-deep hover:brightness-105"
              >
                确认结束
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        dark
        wide
        eyebrow="Live record"
        title="实时实验记录"
        footer={
          <p className="text-[11px] leading-relaxed text-ice/40">
            记录随操作实时保存。实验结束后会自动整理为结构化记录，可编辑、复制与导出。
          </p>
        }
      >
        <div className="mb-5 grid grid-cols-3 gap-2">
          {[
            { label: '实验现象', value: observationCount },
            { label: '异常记录', value: anomalyCount },
            { label: '时间轴事件', value: session.events.length },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-edge bg-deep/40 px-3 py-3 text-center">
              <p className="font-mono text-xl text-ice">{item.value}</p>
              <p className="mt-1 text-[10px] tracking-wide text-ice/35">{item.label}</p>
            </div>
          ))}
        </div>
        <Timeline events={session.events} dark />
      </Modal>

      <CommandHelp
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        supportedRecognition={voice.supportedRecognition}
        supportedSynthesis={voice.supportedSynthesis}
        secureContext={voice.secureContext}
        denied={voice.denied}
        wakeLock={wakeLock}
      />

      <ConfirmDialog
        open={leaveOpen}
        title="暂时离开实验？"
        description="当前实验进度会保留在本机。你可以从首页“未完成的实验”继续，计时将按真实时间继续计算。"
        confirmLabel="离开实验"
        cancelLabel="继续实验"
        onConfirm={handleLeave}
        onCancel={() => setLeaveOpen(false)}
      />
    </div>
  )
}
