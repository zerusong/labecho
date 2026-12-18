/** 可选 AI 服务商：local 表示不填 Key、使用本地规则模式 */
export type AIProviderId =
  | 'local'
  | 'zhipu'
  | 'deepseek'
  | 'qwen'
  | 'doubao'
  | 'kimi'
  | 'openai'
  | 'custom'

/** 三类能力分别配置，可混搭不同厂商或中转站 */
export type AICapability = 'chat' | 'asr' | 'tts'

export type AIConfigStorageMode = 'memory' | 'encrypted'

export type AIModelStatus =
  | 'local'
  | 'unconfigured'
  | 'locked'
  | 'configured'
  | 'connected'
  | 'error'

export interface AIProviderTemplate {
  id: AIProviderId
  name: string
  baseUrl: string
  models: string[]
  asrModels?: string[]
  ttsModels?: string[]
  keyUrl?: string
  note?: string
}

export interface AICapabilityConfig {
  providerId: AIProviderId
  baseUrl: string
  modelId: string
  enabled: boolean
}

export interface AIProfile {
  id: string
  name: string
  chat: AICapabilityConfig
  asr: AICapabilityConfig
  tts: AICapabilityConfig
  /** 云端 TTS 音色，例如 alloy / nova / 自定义中转站音色 */
  ttsVoice: string
  /** 云端 TTS 语速，0.5 - 2 */
  ttsRate: number
}

export interface AISettingsConfig {
  enabled: boolean
  /** 兼容旧字段：当前配置的对话模型服务商 */
  providerId: AIProviderId
  /** 兼容旧字段：当前配置的对话模型 */
  modelId: string
  activeProfileId: string
  profiles: AIProfile[]
  storageMode: AIConfigStorageMode
  /** 浏览器兜底音色（为空自动选择自然中文音色） */
  browserVoiceName: string
  browserRate: number
}

export interface AIProfileKeys {
  chat?: string
  asr?: string
  tts?: string
}

/** 只在内存中保存；加密模式下整体加密写入 IndexedDB */
export type AIKeysMap = Record<string, AIProfileKeys>

export interface TestConnectionResult {
  ok: boolean
  capability: AICapability
  providerId: string
  providerName: string
  modelId: string
  modelLabel: string
  latencyMs: number
  reply: string
}

export interface ModelOption {
  id: string
}

export interface EncryptedKeyRecord {
  id: 'default'
  ciphertext: ArrayBuffer
  salt: Uint8Array
  iv: Uint8Array
  iterations: number
  createdAt: number
}

export const MODEL_STATUS_LABELS: Record<AIModelStatus, string> = {
  local: '本地模式 · 已就绪',
  unconfigured: '本地模式 · 已就绪',
  locked: '增强模式 · 已锁定',
  configured: '增强模式 · 待验证',
  connected: 'AI 已连接',
  error: '连接异常',
}

export const CAPABILITY_LABELS: Record<AICapability, string> = {
  chat: '对话模型',
  asr: '语音识别',
  tts: '语音合成',
}

export const CAPABILITY_HINTS: Record<AICapability, string> = {
  chat: '用于实验文档智能导入、自然语言指令理解',
  asr: '说话时实时转写，未配置时使用浏览器识别兜底',
  tts: '高质量自然音色播报，未配置时使用浏览器合成音兜底',
}
