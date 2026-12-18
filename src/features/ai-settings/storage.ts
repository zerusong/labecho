import type { AIProfile, AISettingsConfig, EncryptedKeyRecord } from './types'
import {
  DEFAULT_AI_CONFIG,
  createCapabilityConfig,
  createProfile,
  normalizeBaseUrl,
} from './providers'

const DB_NAME = 'labecho-secure-ai'
const DB_VERSION = 1
const STORE_NAME = 'keys'
const RECORD_ID: EncryptedKeyRecord['id'] = 'default'
const CONFIG_KEY = 'labecho:ai-config:v2'
const LEGACY_CONFIG_KEY = 'labecho:ai-config:v1'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB。'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本地安全存储。'))
  })
}

export async function loadEncryptedRecord(): Promise<EncryptedKeyRecord | null> {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).get(RECORD_ID)
      request.onsuccess = () => resolve((request.result as EncryptedKeyRecord | undefined) ?? null)
      request.onerror = () => reject(request.error ?? new Error('读取加密密钥失败。'))
    })
  } finally {
    db.close()
  }
}

export async function saveEncryptedRecord(record: EncryptedKeyRecord): Promise<void> {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(record)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('保存加密密钥失败。'))
    })
  } finally {
    db.close()
  }
}

export async function deleteEncryptedRecord(): Promise<void> {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).delete(RECORD_ID)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('清除加密密钥失败。'))
    })
  } finally {
    db.close()
  }
}

function normalizeProfile(input: unknown): AIProfile | null {
  if (!input || typeof input !== 'object') return null
  const record = input as Record<string, unknown>
  const profile = createProfile(
    typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 40) : '配置',
  )
  if (typeof record.id === 'string' && record.id.trim()) profile.id = record.id.trim()
  for (const capability of ['chat', 'asr', 'tts'] as const) {
    const raw = record[capability]
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Record<string, unknown>
    const providerId =
      typeof item.providerId === 'string' ? (item.providerId as AIProfile['chat']['providerId']) : 'local'
    const fallback = createCapabilityConfig(providerId, capability)
    profile[capability] = {
      providerId,
      baseUrl:
        typeof item.baseUrl === 'string' ? normalizeBaseUrl(item.baseUrl) : fallback.baseUrl,
      modelId: typeof item.modelId === 'string' ? item.modelId.trim().slice(0, 120) : fallback.modelId,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : fallback.enabled,
    }
  }
  profile.ttsVoice =
    typeof record.ttsVoice === 'string' && record.ttsVoice.trim()
      ? record.ttsVoice.trim().slice(0, 40)
      : 'alloy'
  profile.ttsRate =
    typeof record.ttsRate === 'number' && record.ttsRate >= 0.5 && record.ttsRate <= 2
      ? record.ttsRate
      : 1
  return profile
}

/** 只持久化非敏感配置，绝不写入 API Key */
export function loadAISettingsConfig(): AISettingsConfig {
  if (typeof localStorage === 'undefined') return DEFAULT_AI_CONFIG
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AISettingsConfig>
      const profiles = Array.isArray(parsed.profiles)
        ? parsed.profiles.map(normalizeProfile).filter((item): item is AIProfile => Boolean(item))
        : []
      if (!profiles.length) profiles.push(createProfile())
      const activeProfileId =
        typeof parsed.activeProfileId === 'string' &&
        profiles.some((profile) => profile.id === parsed.activeProfileId)
          ? parsed.activeProfileId
          : profiles[0].id
      const active = profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0]
      return {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
        providerId: active.chat.providerId,
        modelId: active.chat.modelId,
        activeProfileId,
        profiles,
        storageMode: parsed.storageMode === 'encrypted' ? 'encrypted' : 'memory',
        browserVoiceName:
          typeof parsed.browserVoiceName === 'string' ? parsed.browserVoiceName : '',
        browserRate:
          typeof parsed.browserRate === 'number' && parsed.browserRate >= 0.5 && parsed.browserRate <= 2
            ? parsed.browserRate
            : 1,
      }
    }

    // 旧版单厂商配置迁移为一条对话模型配置
    const legacyRaw = localStorage.getItem(LEGACY_CONFIG_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Record<string, unknown>
      const profile = createProfile('默认配置')
      const legacyProvider = legacy.providerId === 'local' ? 'local' : 'zhipu'
      profile.chat = createCapabilityConfig(legacyProvider, 'chat')
      return {
        ...DEFAULT_AI_CONFIG,
        enabled: typeof legacy.enabled === 'boolean' ? legacy.enabled : true,
        providerId: profile.chat.providerId,
        modelId: profile.chat.modelId,
        activeProfileId: profile.id,
        profiles: [profile],
        storageMode: legacy.storageMode === 'encrypted' ? 'encrypted' : 'memory',
      }
    }
  } catch {
    return DEFAULT_AI_CONFIG
  }
  return DEFAULT_AI_CONFIG
}

export function saveAISettingsConfig(config: AISettingsConfig): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      CONFIG_KEY,
      JSON.stringify({
        enabled: config.enabled,
        activeProfileId: config.activeProfileId,
        profiles: config.profiles,
        storageMode: config.storageMode,
        browserVoiceName: config.browserVoiceName,
        browserRate: config.browserRate,
      }),
    )
  } catch {
    // 本地配置保存失败不会影响当前会话使用
  }
}
