import type { AIRequestResult, AIServiceStatus, AIRawStep } from './types'
import type {
  AICapability,
  ModelOption,
  TestConnectionResult,
} from '../ai-settings/types'

export class AIServiceError extends Error {
  code: string
  status: number

  constructor(message: string, code = 'AI_ERROR', status = 0) {
    super(message)
    this.name = 'AIServiceError'
    this.code = code
    this.status = status
  }
}

function stringValue(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function stringList(value: unknown, maxLength: number, limit: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, limit)
}

function normalizeRawStep(step: unknown): AIRawStep | null {
  if (!step || typeof step !== 'object') return null
  const input = step as Record<string, unknown>
  const sourceInput =
    input.source && typeof input.source === 'object'
      ? (input.source as Record<string, unknown>)
      : null
  let durationSec: number | null = null
  if (input.durationSec !== null && input.durationSec !== undefined && input.durationSec !== '') {
    const parsed = Number(input.durationSec)
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 3600) durationSec = parsed
  }
  return {
    title: stringValue(input.title, 80),
    detail: stringValue(input.detail, 800),
    durationSec,
    cautions: stringValue(input.cautions, 400),
    needsReview: Boolean(input.needsReview),
    reviewReasons: stringList(input.reviewReasons, 160, 6),
    source: sourceInput
      ? {
          section: stringValue(sourceInput.section, 100),
          excerpt: stringValue(sourceInput.excerpt, 1200),
          page:
            Number.isInteger(Number(sourceInput.page)) && Number(sourceInput.page) > 0
              ? Number(sourceInput.page)
              : undefined,
        }
      : undefined,
  }
}

export function normalizeAIResponse(payload: unknown): AIRequestResult {
  if (!payload || typeof payload !== 'object') {
    throw new AIServiceError('AI 返回结构无效。', 'AI_RESPONSE_INVALID')
  }
  const input = payload as Record<string, unknown>
  const steps = Array.isArray(input.steps)
    ? input.steps.map(normalizeRawStep).filter((step): step is AIRawStep => Boolean(step))
    : []
  return {
    name: stringValue(input.name, 120),
    purpose: stringValue(input.purpose, 600),
    blocked: Boolean(input.blocked),
    steps,
    warnings: stringList(input.warnings, 240, 8),
    safetyNotes: stringList(input.safetyNotes, 300, 8),
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

export async function fetchAIStatus(): Promise<AIServiceStatus> {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch('/api/ai/status', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('status unavailable')
    const data = (await response.json()) as Record<string, unknown>
    return {
      configured: Boolean(data.configured),
      mode: data.mode === 'ai' ? 'ai' : 'local',
      model: typeof data.model === 'string' ? data.model : null,
      maxInputChars: Number.isFinite(Number(data.maxInputChars))
        ? Number(data.maxInputChars)
        : undefined,
    }
  } catch {
    return {
      configured: false,
      mode: 'local',
      model: null,
      unreachable: true,
    }
  } finally {
    window.clearTimeout(timeoutId)
  }
}

export async function requestAIAnalysis(options: {
  text: string
  fileName: string
  section?: string
  signal?: AbortSignal
  apiKey?: string
  providerId?: string
  baseUrl?: string
  modelId?: string
}): Promise<AIRequestResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`

  let response: Response
  try {
    response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: options.text,
        fileName: options.fileName,
        section: options.section || '',
        providerId: options.providerId || 'zhipu',
        baseUrl: options.baseUrl || '',
        modelId: options.modelId || 'glm-4.7-flash',
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError('无法连接 AI 服务，请检查网络或改用本地规则模式。', 'NETWORK_ERROR')
  }

  const payload = await readJson(response)

  if (!response.ok) {
    const message =
      typeof payload.error === 'string' ? payload.error : 'AI 服务请求失败，请稍后重试。'
    const code = typeof payload.code === 'string' ? payload.code : 'AI_ERROR'
    throw new AIServiceError(message, code, response.status)
  }

  const result = payload.result
  if (!result) throw new AIServiceError('AI 未返回结果，请重试。', 'AI_RESPONSE_INVALID')
  return normalizeAIResponse(result)
}

/** 真实测试连接：只发送一句测试指令，不包含任何用户文档 */
export async function requestConnectionTest(options: {
  apiKey: string
  capability: AICapability
  providerId?: string
  baseUrl?: string
  modelId?: string
  signal?: AbortSignal
}): Promise<TestConnectionResult> {
  const key = options.apiKey.trim()
  if (!key) throw new AIServiceError('请先填写 API Key。', 'MISSING_KEY', 0)

  let response: Response
  try {
    response = await fetch('/api/ai/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        capability: options.capability,
        providerId: options.providerId || 'zhipu',
        baseUrl: options.baseUrl || '',
        modelId: options.modelId || '',
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError(
      '无法连接本站 AI 服务接口，请确认已启动 npm run dev 或部署了 /api/ai 服务。',
      'SERVICE_UNAVAILABLE',
    )
  }

  const payload = await readJson(response)

  if (!response.ok) {
    const message =
      typeof payload.error === 'string' ? payload.error : '连接测试失败，请稍后重试。'
    const code = typeof payload.code === 'string' ? payload.code : 'TEST_ERROR'
    throw new AIServiceError(message, code, response.status)
  }

  const latencyMs = Number(payload.latencyMs)
  const capability = payload.capability === 'asr' || payload.capability === 'tts'
    ? payload.capability
    : options.capability
  return {
    ok: true,
    capability,
    providerId: stringValue(payload.providerId, 40) || 'custom',
    providerName: stringValue(payload.providerName, 60) || 'AI 服务商',
    modelId: stringValue(payload.modelId, 100) || options.modelId || '',
    modelLabel: stringValue(payload.modelLabel, 100) || stringValue(payload.modelId, 100),
    latencyMs: Number.isFinite(latencyMs) ? Math.max(0, Math.round(latencyMs)) : 0,
    reply: stringValue(payload.reply, 120),
  }
}

/** 一键拉取模型列表（OpenAI 兼容 GET /models） */
export async function requestModelList(options: {
  apiKey: string
  providerId?: string
  baseUrl: string
  signal?: AbortSignal
}): Promise<ModelOption[]> {
  const key = options.apiKey.trim()
  if (!key) throw new AIServiceError('请先填写 API Key。', 'MISSING_KEY', 0)

  let response: Response
  try {
    response = await fetch('/api/ai/models', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        providerId: options.providerId || 'custom',
        baseUrl: options.baseUrl,
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError('无法连接本站 AI 服务接口，请检查网络。', 'SERVICE_UNAVAILABLE')
  }

  const payload = await readJson(response)
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : '拉取模型列表失败。'
    const code = typeof payload.code === 'string' ? payload.code : 'MODELS_ERROR'
    throw new AIServiceError(message, code, response.status)
  }
  const list = Array.isArray(payload.models) ? payload.models : []
  return list
    .filter((item): item is string => typeof item === 'string')
    .map((id) => ({ id }))
    .slice(0, 200)
}

export interface CommandInterpretation {
  action: string
  text: string
}

/** 本地规则匹配不到时，再交给模型理解自然语言意图 */
export async function requestCommandInterpretation(options: {
  text: string
  stepTitle?: string
  apiKey: string
  providerId: string
  baseUrl: string
  modelId: string
  signal?: AbortSignal
}): Promise<CommandInterpretation> {
  let response: Response
  try {
    response = await fetch('/api/ai/command', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        text: options.text,
        stepTitle: options.stepTitle || '',
        providerId: options.providerId,
        baseUrl: options.baseUrl,
        modelId: options.modelId,
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError('无法连接 AI 服务，请检查网络。', 'NETWORK_ERROR')
  }

  const payload = await readJson(response)
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : 'AI 理解失败。'
    const code = typeof payload.code === 'string' ? payload.code : 'AI_ERROR'
    throw new AIServiceError(message, code, response.status)
  }
  return {
    action: typeof payload.action === 'string' ? payload.action : 'none',
    text: typeof payload.text === 'string' ? payload.text : '',
  }
}

/** 云端 TTS：返回可播放的音频 Blob */
export async function requestCloudSpeech(options: {
  text: string
  apiKey: string
  providerId: string
  baseUrl: string
  modelId: string
  voice: string
  rate: number
  signal?: AbortSignal
}): Promise<Blob> {
  let response: Response
  try {
    response = await fetch('/api/ai/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        text: options.text,
        providerId: options.providerId,
        baseUrl: options.baseUrl,
        modelId: options.modelId,
        voice: options.voice,
        rate: options.rate,
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError('云端语音合成连接失败。', 'NETWORK_ERROR')
  }

  if (!response.ok) {
    const payload = await readJson(response)
    const message = typeof payload.error === 'string' ? payload.error : '云端语音合成失败。'
    const code = typeof payload.code === 'string' ? payload.code : 'TTS_ERROR'
    throw new AIServiceError(message, code, response.status)
  }
  return response.blob()
}

/** 云端语音识别：上传一小段音频，返回文字 */
export async function requestTranscription(options: {
  audioBase64: string
  mimeType: string
  apiKey: string
  providerId: string
  baseUrl: string
  modelId: string
  signal?: AbortSignal
}): Promise<string> {
  let response: Response
  try {
    response = await fetch('/api/ai/transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        audio: options.audioBase64,
        mimeType: options.mimeType,
        providerId: options.providerId,
        baseUrl: options.baseUrl,
        modelId: options.modelId,
      }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new AIServiceError('云端语音识别连接失败。', 'NETWORK_ERROR')
  }

  const payload = await readJson(response)
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : '云端语音识别失败。'
    const code = typeof payload.code === 'string' ? payload.code : 'ASR_ERROR'
    throw new AIServiceError(message, code, response.status)
  }
  return typeof payload.text === 'string' ? payload.text.trim() : ''
}
