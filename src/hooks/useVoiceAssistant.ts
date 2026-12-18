import { useCallback, useEffect, useRef, useState } from 'react'
import { requestCloudSpeech, requestTranscription } from '../features/ai-import/aiClient'

/** 浏览器语音识别的最小类型定义（Web Speech API 尚未进入所有 TS lib.dom） */
interface RecognitionAlternative {
  transcript: string
}
interface RecognitionResult {
  isFinal: boolean
  length: number
  [index: number]: RecognitionAlternative
}
interface RecognitionResultList {
  length: number
  [index: number]: RecognitionResult
}
interface RecognitionEvent {
  resultIndex: number
  results: RecognitionResultList
}
interface RecognitionErrorEvent {
  error: string
  message?: string
}
interface RecognitionInstance {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}
type RecognitionCtor = new () => RecognitionInstance

export type VoiceConnectionState =
  | 'paused'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error'
  | 'unsupported'

export interface CloudVoiceConfig {
  apiKey: string
  providerId: string
  baseUrl: string
  modelId: string
  voice?: string
  rate?: number
}

export type VoiceMode = 'cloud' | 'browser' | 'none'

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

/** 优先选择更自然的中文系统音色 */
function pickChineseVoice(preferredName?: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null
  if (preferredName) {
    const matched = voices.find((voice) => voice.name === preferredName)
    if (matched) return matched
  }
  const naturalNames = [
    /Xiaoxiao/i,
    /Yunxi/i,
    /Yunyang/i,
    /Ting[-\s]?Ting/i,
    /Huihui/i,
    /Yaoyao/i,
    /Mei[-\s]?Jia/i,
    /Google\s*普通话/i,
  ]
  for (const name of naturalNames) {
    const found = voices.find((voice) => name.test(voice.name) && /^zh/i.test(voice.lang))
    if (found) return found
  }
  return (
    voices.find((voice) => /^zh[-_]CN/i.test(voice.lang) && voice.localService) ??
    voices.find((voice) => /^zh[-_]CN/i.test(voice.lang)) ??
    voices.find((voice) => /^zh/i.test(voice.lang)) ??
    null
  )
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': '麦克风权限被拒绝。请允许麦克风，或改用按钮操作。',
  'service-not-allowed': '浏览器未允许语音识别服务，请检查权限或改用按钮操作。',
  'audio-capture': '没有检测到可用的麦克风，请检查设备后重试。',
  network: '语音识别网络异常，请检查网络后重试。',
  'no-speech': '没有听到声音，请靠近麦克风再说一次。',
  aborted: '',
}

const BARGE_IN_PATTERN = /^(停|停一下|停止|别说了|不要说了|暂停播报|安静)$/
const BARGE_IN_TEST = /^(停|停一下|停止|别说了|不要说了|暂停播报|安静)$/

/** 常用短语预生成缓存，播放时零延迟（与运行页实际播报文案一致） */
const CLOUD_TTS_PHRASES = [
  '已记录异常。',
  '已记录现象。',
  '已撤销上一条记录。',
  '好的，下一步。',
  '计时开始。',
]

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const index = result.indexOf(',')
      resolve(index >= 0 ? result.slice(index + 1) : '')
    }
    reader.onerror = () => reject(reader.error ?? new Error('音频读取失败'))
    reader.readAsDataURL(blob)
  })
}

export interface VoiceAssistant {
  supportedRecognition: boolean
  supportedSynthesis: boolean
  secureContext: boolean
  state: VoiceConnectionState
  listening: boolean
  speaking: boolean
  connecting: boolean
  interim: string
  lastHeard: string
  error: string | null
  denied: boolean
  recognitionMode: VoiceMode
  synthesisMode: VoiceMode
  startListening: () => void
  retryConnection: () => void
  stopListening: () => void
  stopSpeaking: () => void
  speak: (text: string) => Promise<void>
  clearError: () => void
  browserVoiceName?: string
  browserRate: number
  browserPitch: number
}

export interface VoiceAssistantOptions {
  onBargeIn?: () => void
  /** 浏览器兜底音色名称；为空时自动选择自然中文音色 */
  browserVoiceName?: string
  browserRate?: number
  browserPitch?: number
  /** 自带 Key 的云端 TTS 配置；为空时使用浏览器合成音 */
  cloudTts?: CloudVoiceConfig | null
  /** 自带 Key 的云端 ASR 配置；为空时使用浏览器识别 */
  cloudAsr?: CloudVoiceConfig | null
}

/**
 * 统一管理语音识别与语音合成。
 * 运行页同一时间只暴露一个语音状态：
 * 播报中 / 聆听中 / 连接中 / 连接失败 / 已暂停。
 * 连接超过 3 秒未成功会进入失败状态，由用户一键重试或改用按钮。
 */
export function useVoiceAssistant(
  onFinal: (text: string) => void,
  options: VoiceAssistantOptions = {},
): VoiceAssistant {
  const onFinalRef = useRef(onFinal)
  useEffect(() => {
    onFinalRef.current = onFinal
  }, [onFinal])
  const onBargeInRef = useRef(options.onBargeIn)
  useEffect(() => {
    onBargeInRef.current = options.onBargeIn
  }, [options.onBargeIn])

  const cloudTtsRef = useRef<CloudVoiceConfig | null>(options.cloudTts ?? null)
  useEffect(() => {
    cloudTtsRef.current = options.cloudTts ?? null
  }, [options.cloudTts])
  const cloudAsrRef = useRef<CloudVoiceConfig | null>(options.cloudAsr ?? null)
  useEffect(() => {
    cloudAsrRef.current = options.cloudAsr ?? null
  }, [options.cloudAsr])

  const browserSupported = getRecognitionCtor() !== null
  const supportedRecognition = browserSupported || Boolean(options.cloudAsr?.apiKey)
  const supportedSynthesis =
    (typeof window !== 'undefined' && 'speechSynthesis' in window) ||
    Boolean(options.cloudTts?.apiKey)
  const [secureContext] = useState<boolean>(
    () => typeof window !== 'undefined' && window.isSecureContext,
  )

  const recognitionMode: VoiceMode = options.cloudAsr?.apiKey
    ? 'cloud'
    : browserSupported
      ? 'browser'
      : 'none'
  const synthesisMode: VoiceMode = options.cloudTts?.apiKey
    ? 'cloud'
    : typeof window !== 'undefined' && 'speechSynthesis' in window
      ? 'browser'
      : 'none'

  const recRef = useRef<RecognitionInstance | null>(null)
  const wantListenRef = useRef(false)
  const speakingRef = useRef(false)
  const runningRef = useRef(false)
  const deniedRef = useRef(false)
  const fatalErrorRef = useRef(false)
  const mountedRef = useRef(true)
  const restartTimerRef = useRef<number | null>(null)
  const connectTimerRef = useRef<number | null>(null)
  const lastFinalRef = useRef<{ text: string; at: number }>({ text: '', at: 0 })
  const speakSeqRef = useRef(0)

  // 云端 TTS
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioCacheRef = useRef<Map<string, string>>(new Map())
  const prefetchingRef = useRef(false)

  // 云端 ASR（分段流式）
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const utteranceStartRef = useRef(0)
  const lastTranscriptRef = useRef('')
  const lastLoudAtRef = useRef(0)
  const utteranceActiveRef = useRef(false)
  const transcribingRef = useRef(false)
  const finalizingRef = useRef(false)
  const cloudActiveRef = useRef(false)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const transcribeTimerRef = useRef<number | null>(null)
  const vadTimerRef = useRef<number | null>(null)

  const [state, setState] = useState<VoiceConnectionState>(
    supportedRecognition ? 'paused' : 'unsupported',
  )
  const [interim, setInterim] = useState('')
  const [lastHeard, setLastHeard] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [denied, setDenied] = useState(false)

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
  }, [])

  const clearConnectTimer = useCallback(() => {
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current)
      connectTimerRef.current = null
    }
  }, [])

  const stopCloudAsr = useCallback(() => {
    cloudActiveRef.current = false
    if (transcribeTimerRef.current !== null) {
      window.clearInterval(transcribeTimerRef.current)
      transcribeTimerRef.current = null
    }
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current)
      vadTimerRef.current = null
    }
    const recorder = recorderRef.current
    if (recorder) {
      recorder.ondataavailable = null
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch {
        // 忽略
      }
      recorderRef.current = null
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
    try {
      void audioContextRef.current?.close()
    } catch {
      // 忽略
    }
    audioContextRef.current = null
    analyserRef.current = null
    chunksRef.current = []
    utteranceStartRef.current = 0
    lastTranscriptRef.current = ''
    utteranceActiveRef.current = false
    transcribingRef.current = false
    finalizingRef.current = false
    setInterim('')
  }, [])

  const failConnection = useCallback(
    (message: string) => {
      clearConnectTimer()
      clearRestartTimer()
      wantListenRef.current = false
      fatalErrorRef.current = true
      stopCloudAsr()
      setError(message)
      setInterim('')
      setState('error')
      const rec = recRef.current
      if (rec) {
        try {
          rec.abort()
        } catch {
          // 忽略
        }
      }
      runningRef.current = false
    },
    [clearConnectTimer, clearRestartTimer, stopCloudAsr],
  )

  const startRecognition = useCallback(() => {
    if (!mountedRef.current) return
    if (cloudAsrRef.current?.apiKey) return
    const rec = recRef.current
    if (!rec || !wantListenRef.current || deniedRef.current || fatalErrorRef.current) return
    if (runningRef.current) return
    clearConnectTimer()
    if (!speakingRef.current) setState('connecting')
    connectTimerRef.current = window.setTimeout(() => {
      connectTimerRef.current = null
      if (runningRef.current) return
      if (speakingRef.current) return
      failConnection('语音连接超时（3秒）。请检查麦克风权限或网络，然后一键重试。')
    }, 3000)
    try {
      rec.start()
    } catch {
      // 部分浏览器在启动瞬间抛错但随后仍触发 onstart；由 3 秒超时兜底
    }
  }, [clearConnectTimer, failConnection])

  const scheduleRestart = useCallback(
    (delay = 280) => {
      if (!mountedRef.current) return
      clearRestartTimer()
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null
        if (wantListenRef.current && !deniedRef.current && !fatalErrorRef.current) {
          startRecognition()
        }
      }, delay)
    },
    [clearRestartTimer, startRecognition],
  )

  const finishSpeakingState = useCallback(
    (seq: number) => {
      if (seq !== speakSeqRef.current) return
      speakingRef.current = false
      if (wantListenRef.current && mountedRef.current && !deniedRef.current) {
        if (cloudActiveRef.current) {
          setState('listening')
        } else if (runningRef.current) {
          setState('listening')
        } else {
          setState('connecting')
          startRecognition()
        }
      } else if (!fatalErrorRef.current) {
        setState('paused')
      }
    },
    [startRecognition],
  )

  const stopSpeakingInternal = useCallback(() => {
    speakSeqRef.current += 1
    speakingRef.current = false
    const audio = audioRef.current
    if (audio) {
      try {
        audio.pause()
        audio.currentTime = 0
      } catch {
        // 忽略
      }
      audioRef.current = null
    }
    try {
      window.speechSynthesis?.cancel()
    } catch {
      // 忽略
    }
    if (wantListenRef.current && !deniedRef.current && !fatalErrorRef.current) {
      if (cloudActiveRef.current || runningRef.current) setState('listening')
      else startRecognition()
    } else if (!fatalErrorRef.current) {
      setState('paused')
    }
  }, [startRecognition])

  const stopSpeaking = useCallback(() => {
    stopSpeakingInternal()
    onBargeInRef.current?.()
  }, [stopSpeakingInternal])

  const speakBrowser = useCallback(
    (content: string, seq: number): Promise<void> => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        finishSpeakingState(seq)
        return Promise.resolve()
      }
      return new Promise<void>((resolve) => {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // 忽略
        }

        const utterance = new SpeechSynthesisUtterance(content)
        utterance.lang = 'zh-CN'
        utterance.rate = options.browserRate ?? 1.02
        utterance.pitch = options.browserPitch ?? 1
        const voice = pickChineseVoice(options.browserVoiceName)
        if (voice) utterance.voice = voice

        let finished = false
        let fallback: number | null = null
        let monitor: number | null = null

        const finish = () => {
          if (finished) return
          finished = true
          if (fallback !== null) window.clearTimeout(fallback)
          if (monitor !== null) window.clearInterval(monitor)
          finishSpeakingState(seq)
          resolve()
        }

        utterance.onend = finish
        utterance.onerror = finish
        fallback = window.setTimeout(finish, Math.min(45000, 5000 + content.length * 300))
        const startedAt = Date.now()
        monitor = window.setInterval(() => {
          if (Date.now() - startedAt < 1200) return
          if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) finish()
        }, 600)
        try {
          window.speechSynthesis.resume()
          window.speechSynthesis.speak(utterance)
        } catch {
          finish()
        }
      })
    },
    [finishSpeakingState, options.browserPitch, options.browserRate, options.browserVoiceName],
  )

  const cacheKeyFor = useCallback((config: CloudVoiceConfig, content: string) => {
    return [config.baseUrl, config.modelId, config.voice || '', config.rate || 1, content].join('|')
  }, [])

  const fetchCloudAudio = useCallback(
    async (config: CloudVoiceConfig, content: string): Promise<string> => {
      const key = cacheKeyFor(config, content)
      const cached = audioCacheRef.current.get(key)
      if (cached) return cached
      const blob = await requestCloudSpeech({
        text: content,
        apiKey: config.apiKey,
        providerId: config.providerId,
        baseUrl: config.baseUrl,
        modelId: config.modelId,
        voice: config.voice || 'alloy',
        rate: config.rate || 1,
      })
      const url = URL.createObjectURL(blob)
      audioCacheRef.current.set(key, url)
      if (audioCacheRef.current.size > 40) {
        const firstKey = audioCacheRef.current.keys().next().value
        if (firstKey) {
          const oldUrl = audioCacheRef.current.get(firstKey)
          if (oldUrl) URL.revokeObjectURL(oldUrl)
          audioCacheRef.current.delete(firstKey)
        }
      }
      return url
    },
    [cacheKeyFor],
  )

  // 常用短语预生成缓存
  useEffect(() => {
    const config = options.cloudTts
    if (!config?.apiKey) return
    let cancelled = false
    const run = async () => {
      if (prefetchingRef.current) return
      prefetchingRef.current = true
      for (const phrase of CLOUD_TTS_PHRASES) {
        if (cancelled) break
        const key = cacheKeyFor(config, phrase)
        if (audioCacheRef.current.has(key)) continue
        try {
          await fetchCloudAudio(config, phrase)
        } catch {
          break
        }
      }
      prefetchingRef.current = false
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [
    cacheKeyFor,
    fetchCloudAudio,
    options.cloudTts?.apiKey,
    options.cloudTts?.baseUrl,
    options.cloudTts?.modelId,
    options.cloudTts?.voice,
    options.cloudTts?.rate,
    options.cloudTts,
  ])

  const speak = useCallback(
    (text: string) => {
      const content = text.trim()
      if (!content) return Promise.resolve()
      const seq = speakSeqRef.current + 1
      speakSeqRef.current = seq
      speakingRef.current = true
      setState('speaking')
      setInterim('')

      // 保持识别运行以支持“停”打断
      if (wantListenRef.current && !deniedRef.current && !fatalErrorRef.current) {
        if (cloudAsrRef.current?.apiKey) {
          if (cloudActiveRef.current) setState('speaking')
        } else {
          startRecognition()
        }
      }

      const config = cloudTtsRef.current
      if (config?.apiKey) {
        return fetchCloudAudio(config, content)
          .then(
            (url) =>
              new Promise<void>((resolve) => {
                if (seq !== speakSeqRef.current) {
                  resolve()
                  return
                }
                const audio = new Audio(url)
                audioRef.current = audio
                let finished = false
                const finish = () => {
                  if (finished) return
                  finished = true
                  audioRef.current = null
                  finishSpeakingState(seq)
                  resolve()
                }
                audio.onended = finish
                audio.onerror = finish
                const fallback = window.setTimeout(
                  finish,
                  Math.min(60000, 8000 + content.length * 400),
                )
                audio.onended = () => {
                  window.clearTimeout(fallback)
                  finish()
                }
                void audio.play().catch(() => {
                  window.clearTimeout(fallback)
                  // 云端音频播放失败时退回浏览器合成音
                  void speakBrowser(content, seq).then(resolve)
                })
              }),
          )
          .catch(() => speakBrowser(content, seq))
      }

      return speakBrowser(content, seq)
    },
    [fetchCloudAudio, finishSpeakingState, speakBrowser, startRecognition],
  )

  // 初始化浏览器识别器（云识别模式下仍保留，用于能力探测与兜底切换）
  useEffect(() => {
    mountedRef.current = true
    const Ctor = getRecognitionCtor()
    if (!Ctor) return
    const rec = new Ctor()
    rec.lang = 'zh-CN'
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onstart = () => {
      if (!mountedRef.current) return
      runningRef.current = true
      clearConnectTimer()
      fatalErrorRef.current = false
      setError(null)
      if (speakingRef.current) setState('speaking')
      else setState('listening')
    }

    rec.onresult = (event) => {
      if (!mountedRef.current) return
      let interimText = ''
      let finalText = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const transcript = result[0]?.transcript ?? ''
        if (result.isFinal) finalText += transcript
        else interimText += transcript
      }

      const heard = `${interimText}${finalText}`.trim()
      if (speakingRef.current) {
        const compact = heard.replace(/[\s，。！？、,.!?;；:："“”'‘’（）()【】\[\]…—\-~～·]/g, '')
        if (BARGE_IN_PATTERN.test(compact)) {
          stopSpeakingInternal()
          onBargeInRef.current?.()
        }
        return
      }

      if (interimText) setInterim(interimText.trim())
      if (finalText.trim()) {
        const text = finalText.trim()
        setInterim('')
        const last = lastFinalRef.current
        if (last.text === text && Date.now() - last.at < 2500) return
        lastFinalRef.current = { text, at: Date.now() }
        setLastHeard(text)
        setError(null)
        onFinalRef.current(text)
      }
    }

    rec.onerror = (event) => {
      if (!mountedRef.current) return
      runningRef.current = false
      clearConnectTimer()
      if (event.error === 'no-speech' || event.error === 'aborted') {
        if (event.error === 'no-speech') setInterim('')
        return
      }
      if (speakingRef.current && event.error !== 'not-allowed' && event.error !== 'service-not-allowed') {
        return
      }
      const message =
        ERROR_MESSAGES[event.error] ?? `语音识别出错（${event.error}），可改用按钮操作。`
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        deniedRef.current = true
        wantListenRef.current = false
        fatalErrorRef.current = true
        setDenied(true)
      }
      setError(message)
      setState('error')
      setInterim('')
    }

    rec.onend = () => {
      if (!mountedRef.current) return
      runningRef.current = false
      setInterim('')
      if (!wantListenRef.current || deniedRef.current || fatalErrorRef.current) {
        if (!speakingRef.current && !fatalErrorRef.current) setState('paused')
        return
      }
      if (!speakingRef.current) setState('connecting')
      scheduleRestart(280)
    }

    recRef.current = rec
    return () => {
      mountedRef.current = false
      clearRestartTimer()
      clearConnectTimer()
      wantListenRef.current = false
      try {
        rec.abort()
      } catch {
        // 忽略：部分浏览器在未启动时调用会抛错
      }
      recRef.current = null
    }
  }, [clearConnectTimer, clearRestartTimer, scheduleRestart, stopSpeakingInternal])

  const transcribeUtterance = useCallback(
    async (final: boolean): Promise<string> => {
      const config = cloudAsrRef.current
      if (!config?.apiKey) return ''
      const start = utteranceStartRef.current
      const chunks = chunksRef.current.slice(start)
      if (!chunks.length) return ''
      const blob = new Blob(chunks, { type: chunks[0].type || 'audio/webm' })
      if (blob.size < 1200) return lastTranscriptRef.current
      if (transcribingRef.current && !final) return lastTranscriptRef.current
      transcribingRef.current = true
      try {
        const base64 = await blobToBase64(blob)
        if (!base64) return lastTranscriptRef.current
        const text = await requestTranscription({
          audioBase64: base64,
          mimeType: blob.type || 'audio/webm',
          apiKey: config.apiKey,
          providerId: config.providerId,
          baseUrl: config.baseUrl,
          modelId: config.modelId,
        })
        return text
      } catch {
        return lastTranscriptRef.current
      } finally {
        transcribingRef.current = false
      }
    },
    [],
  )

  const finalizeUtterance = useCallback(async () => {
    if (finalizingRef.current) return
    finalizingRef.current = true
    try {
      const text = (await transcribeUtterance(true)) || lastTranscriptRef.current
      utteranceActiveRef.current = false
      setInterim('')
      if (text.trim()) {
        setLastHeard(text.trim())
        onFinalRef.current(text.trim())
      }
      lastTranscriptRef.current = ''
      utteranceStartRef.current = chunksRef.current.length
      // 控制内存占用：只保留最近一小段音频
      if (chunksRef.current.length > 160) {
        chunksRef.current = chunksRef.current.slice(-80)
        utteranceStartRef.current = Math.min(utteranceStartRef.current, 80)
      }
    } finally {
      finalizingRef.current = false
    }
  }, [transcribeUtterance])

  const startCloudAsr = useCallback(() => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      failConnection('当前浏览器不支持云端语音识别，请改用按钮或文字指令。')
      return
    }
    setState('connecting')
    clearConnectTimer()
    connectTimerRef.current = window.setTimeout(() => {
      connectTimerRef.current = null
      if (cloudActiveRef.current) return
      failConnection('语音连接超时（3秒）。请检查麦克风权限或网络，然后一键重试。')
    }, 3000)

    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((stream) => {
        clearConnectTimer()
        if (!wantListenRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        mediaStreamRef.current = stream
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AudioCtor) {
          stream.getTracks().forEach((track) => track.stop())
          failConnection('当前浏览器不支持音频分析，请改用浏览器识别模式。')
          return
        }
        const context = new AudioCtor()
        const analyser = context.createAnalyser()
        analyser.fftSize = 1024
        context.createMediaStreamSource(stream).connect(analyser)
        audioContextRef.current = context
        analyserRef.current = analyser

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : ''
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream)
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
        }
        recorderRef.current = recorder
        recorder.start(250)

        cloudActiveRef.current = true
        fatalErrorRef.current = false
        deniedRef.current = false
        setDenied(false)
        setError(null)
        setState('listening')

        // 停顿约 650ms 判定说完
        vadTimerRef.current = window.setInterval(() => {
          const current = analyserRef.current
          if (!current || !cloudActiveRef.current) return
          const data = new Uint8Array(current.fftSize)
          current.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i += 1) {
            const value = (data[i] - 128) / 128
            sum += value * value
          }
          const rms = Math.sqrt(sum / data.length)
          if (speakingRef.current) {
            lastLoudAtRef.current = Date.now()
            return
          }
          if (rms > 0.015) {
            lastLoudAtRef.current = Date.now()
            if (!utteranceActiveRef.current) {
              utteranceActiveRef.current = true
              utteranceStartRef.current = Math.max(0, chunksRef.current.length - 2)
              lastTranscriptRef.current = ''
            }
          } else if (
            utteranceActiveRef.current &&
            Date.now() - lastLoudAtRef.current >= 650 &&
            !finalizingRef.current
          ) {
            void finalizeUtterance()
          }
        }, 120)

        // 说话过程中持续返回中间结果
        transcribeTimerRef.current = window.setInterval(async () => {
          if (!cloudActiveRef.current || transcribingRef.current) return
          if (!utteranceActiveRef.current) return
          const text = await transcribeUtterance(false)
          if (!text) return
          const compact = text.replace(
            /[\s，。！？、,.!?;；:："“”'‘’（）()【】\[\]…—\-~～·]/g,
            '',
          )
          if (speakingRef.current) {
            if (BARGE_IN_TEST.test(compact)) {
              stopSpeakingInternal()
              onBargeInRef.current?.()
            }
            return
          }
          if (text !== lastTranscriptRef.current) {
            lastTranscriptRef.current = text
            setInterim(text)
          }
        }, 1000)
      })
      .catch((mediaError: unknown) => {
        clearConnectTimer()
        const name = (mediaError as { name?: string })?.name
        const message =
          name === 'NotAllowedError' || name === 'SecurityError'
            ? '麦克风权限被拒绝。请在浏览器允许麦克风，或改用按钮操作。'
            : name === 'NotFoundError'
              ? '没有检测到可用的麦克风，请检查设备后重试。'
              : '无法打开麦克风，请检查设备或改用按钮操作。'
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          deniedRef.current = true
          setDenied(true)
        }
        failConnection(message)
      })
  }, [
    clearConnectTimer,
    failConnection,
    finalizeUtterance,
    stopSpeakingInternal,
    transcribeUtterance,
  ])

  const startListening = useCallback(() => {
    if (!supportedRecognition) {
      setError('当前浏览器不支持语音识别，请使用按钮或文字指令。推荐 Chrome / Edge。')
      setState('unsupported')
      return
    }
    deniedRef.current = false
    fatalErrorRef.current = false
    wantListenRef.current = true
    setDenied(false)
    setError(null)
    if (cloudAsrRef.current?.apiKey) {
      if (cloudActiveRef.current) {
        if (!speakingRef.current) setState('listening')
        return
      }
      startCloudAsr()
      return
    }
    if (speakingRef.current) {
      setState('speaking')
      return
    }
    if (runningRef.current) {
      setState('listening')
      return
    }
    setState('connecting')
    startRecognition()
  }, [startCloudAsr, startRecognition, supportedRecognition])

  const retryConnection = useCallback(() => {
    if (!supportedRecognition) return
    deniedRef.current = false
    fatalErrorRef.current = false
    wantListenRef.current = true
    setDenied(false)
    setError(null)
    setState('connecting')
    if (cloudAsrRef.current?.apiKey) {
      stopCloudAsr()
      startCloudAsr()
      return
    }
    startRecognition()
  }, [startCloudAsr, startRecognition, stopCloudAsr, supportedRecognition])

  const stopListening = useCallback(() => {
    wantListenRef.current = false
    fatalErrorRef.current = false
    clearRestartTimer()
    clearConnectTimer()
    runningRef.current = false
    stopCloudAsr()
    setInterim('')
    setError(null)
    setState(supportedRecognition ? 'paused' : 'unsupported')
    const rec = recRef.current
    if (rec) {
      try {
        rec.abort()
      } catch {
        // 忽略停止异常
      }
    }
  }, [clearConnectTimer, clearRestartTimer, stopCloudAsr, supportedRecognition])

  useEffect(
    () => () => {
      mountedRef.current = false
      wantListenRef.current = false
      clearRestartTimer()
      clearConnectTimer()
      stopCloudAsr()
      const audio = audioRef.current
      if (audio) {
        try {
          audio.pause()
        } catch {
          // 忽略
        }
      }
      for (const url of audioCacheRef.current.values()) {
        URL.revokeObjectURL(url)
      }
      audioCacheRef.current.clear()
      try {
        window.speechSynthesis?.cancel()
      } catch {
        // 忽略
      }
      // 不在卸载时取消语音合成：实验结束时需要让“记录已生成”的播报继续完成
    },
    [clearConnectTimer, clearRestartTimer, stopCloudAsr],
  )

  const clearError = useCallback(() => setError(null), [])

  return {
    supportedRecognition,
    supportedSynthesis,
    secureContext,
    state,
    listening: state === 'listening',
    speaking: state === 'speaking',
    connecting: state === 'connecting',
    interim,
    lastHeard,
    error,
    denied,
    recognitionMode,
    synthesisMode,
    startListening,
    retryConnection,
    stopListening,
    stopSpeaking,
    speak,
    clearError,
    browserVoiceName: options.browserVoiceName,
    browserRate: options.browserRate ?? 1.02,
    browserPitch: options.browserPitch ?? 1,
  }
}
