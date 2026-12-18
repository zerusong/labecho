import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  AICapability,
  AICapabilityConfig,
  AIConfigStorageMode,
  AIKeysMap,
  AIModelStatus,
  AIProfile,
  AISettingsConfig,
  EncryptedKeyRecord,
  ModelOption,
  TestConnectionResult,
} from './types'
import { DEFAULT_AI_CONFIG } from './providers'
import {
  deleteEncryptedRecord,
  loadAISettingsConfig,
  loadEncryptedRecord,
  saveAISettingsConfig,
  saveEncryptedRecord,
} from './storage'
import { decryptApiKey, encryptApiKey } from './crypto'
import {
  AIServiceError,
  requestConnectionTest,
  requestModelList,
} from '../ai-import/aiClient'

type ConnectionState = 'idle' | 'testing' | 'connected' | 'error'

interface AISettingsContextValue {
  config: AISettingsConfig
  activeProfile: AIProfile
  chat: AICapabilityConfig
  asr: AICapabilityConfig
  tts: AICapabilityConfig
  keys: AIKeysMap
  apiKey: string
  hasStoredSecret: boolean
  locked: boolean
  ready: boolean
  modelStatus: AIModelStatus
  isConfigured: boolean
  asrConfigured: boolean
  ttsConfigured: boolean
  connectionState: ConnectionState
  isTesting: boolean
  lastTest: TestConnectionResult | null
  lastErrorCode: string
  keyFor: (capability: AICapability, profileId?: string) => string
  saveConfig: (next: AISettingsConfig) => void
  saveMemorySecret: (nextKeys: AIKeysMap, next: AISettingsConfig) => Promise<void>
  saveEncryptedSecret: (
    nextKeys: AIKeysMap,
    password: string,
    next: AISettingsConfig,
  ) => Promise<void>
  unlock: (password: string) => Promise<void>
  lock: () => void
  clearSavedKey: () => Promise<void>
  testConnection: (
    capability: AICapability,
    candidateKey?: string,
    override?: AICapabilityConfig,
  ) => Promise<TestConnectionResult>
  fetchModels: (
    capability: AICapability,
    candidateKey?: string,
    override?: AICapabilityConfig,
  ) => Promise<ModelOption[]>
  markAnalysisSuccess: () => void
  markAnalysisError: (code?: string) => void
  resetConnectionState: () => void
}

const AISettingsContext = createContext<AISettingsContextValue | null>(null)

/** 配置顶层兼容字段始终指向当前激活配置的对话模型 */
function withActiveProfile(
  config: AISettingsConfig,
  profiles: AIProfile[],
  activeProfileId: string,
): AISettingsConfig {
  const active = profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0]
  return {
    ...config,
    profiles,
    activeProfileId: active.id,
    providerId: active.chat.providerId,
    modelId: active.chat.modelId,
  }
}

function isCapabilityReady(
  capability: AICapabilityConfig,
  key: string | undefined,
): boolean {
  return Boolean(
    capability.enabled &&
      capability.providerId !== 'local' &&
      capability.baseUrl &&
      capability.modelId &&
      key,
  )
}

export function AISettingsProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AISettingsConfig>(() => loadAISettingsConfig())
  const [keys, setKeys] = useState<AIKeysMap>({})
  const [hasStoredSecret, setHasStoredSecret] = useState(false)
  const [locked, setLocked] = useState(false)
  const [ready, setReady] = useState(false)
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle')
  const [lastTest, setLastTest] = useState<TestConnectionResult | null>(null)
  const [lastErrorCode, setLastErrorCode] = useState('')

  useEffect(() => {
    let active = true
    void loadEncryptedRecord()
      .then((record) => {
        if (!active) return
        setHasStoredSecret(Boolean(record))
        if (record) setLocked(true)
      })
      .catch(() => {
        // IndexedDB 不可用时自动退回仅本次使用模式
        if (active) setLocked(false)
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  const activeProfile = useMemo(() => {
    const found = config.profiles.find((profile) => profile.id === config.activeProfileId)
    return found ?? config.profiles[0] ?? DEFAULT_AI_CONFIG.profiles[0]
  }, [config.activeProfileId, config.profiles])

  const keyFor = useCallback(
    (capability: AICapability, profileId?: string) => {
      const id = profileId ?? activeProfile.id
      return keys[id]?.[capability] ?? ''
    },
    [activeProfile.id, keys],
  )

  const saveConfig = useCallback((next: AISettingsConfig) => {
    const normalized = withActiveProfile(next, next.profiles, next.activeProfileId)
    setConfig(normalized)
    saveAISettingsConfig(normalized)
  }, [])

  const saveMemorySecret = useCallback(
    async (nextKeys: AIKeysMap, next: AISettingsConfig) => {
      if (hasStoredSecret) {
        await deleteEncryptedRecord().catch(() => undefined)
      }
      setKeys(nextKeys)
      setLocked(false)
      setHasStoredSecret(false)
      saveConfig({ ...next, storageMode: 'memory' })
    },
    [hasStoredSecret, saveConfig],
  )

  const saveEncryptedSecret = useCallback(
    async (nextKeys: AIKeysMap, password: string, next: AISettingsConfig) => {
      const encrypted = await encryptApiKey(JSON.stringify(nextKeys), password)
      const record: EncryptedKeyRecord = {
        id: 'default',
        ciphertext: encrypted.ciphertext,
        salt: encrypted.salt,
        iv: encrypted.iv,
        iterations: encrypted.iterations,
        createdAt: Date.now(),
      }
      await saveEncryptedRecord(record)
      setKeys(nextKeys)
      setLocked(false)
      setHasStoredSecret(true)
      saveConfig({ ...next, storageMode: 'encrypted' })
    },
    [saveConfig],
  )

  const unlock = useCallback(async (password: string) => {
    const record = await loadEncryptedRecord()
    if (!record) throw new Error('没有找到已保存的加密密钥。')
    const decrypted = await decryptApiKey(record, password)
    let parsed: AIKeysMap = {}
    try {
      parsed = JSON.parse(decrypted) as AIKeysMap
    } catch {
      throw new Error('已保存的密钥格式异常，请清除后重新配置。')
    }
    if (!parsed || typeof parsed !== 'object') parsed = {}
    setKeys(parsed)
    setLocked(false)
    setConnectionState('idle')
    setLastTest(null)
    setLastErrorCode('')
  }, [])

  const lock = useCallback(() => {
    setKeys({})
    setLocked(hasStoredSecret)
    setConnectionState('idle')
    setLastTest(null)
    setLastErrorCode('')
  }, [hasStoredSecret])

  const clearSavedKey = useCallback(async () => {
    await deleteEncryptedRecord().catch(() => undefined)
    setKeys({})
    setHasStoredSecret(false)
    setLocked(false)
    setConnectionState('idle')
    setLastTest(null)
    setLastErrorCode('')
    setConfig((current) => {
      const next = { ...current, storageMode: 'memory' as AIConfigStorageMode }
      saveAISettingsConfig(next)
      return next
    })
  }, [])

  const resolveTestConfig = useCallback(
    (capability: AICapability, override?: AICapabilityConfig): AICapabilityConfig => {
      if (override) return override
      return activeProfile[capability]
    },
    [activeProfile],
  )

  const testConnection = useCallback(
    async (
      capability: AICapability,
      candidateKey?: string,
      override?: AICapabilityConfig,
    ): Promise<TestConnectionResult> => {
      const target = resolveTestConfig(capability, override)
      const key = (candidateKey ?? keyFor(capability)).trim()
      if (!key) {
        throw new AIServiceError('请先填写 API Key。', 'MISSING_KEY', 0)
      }
      if (!target.baseUrl.trim()) {
        throw new AIServiceError('请先填写接口地址（Base URL）。', 'INVALID_BASE_URL', 0)
      }
      if (!target.modelId.trim()) {
        throw new AIServiceError('请先填写或选择模型名。', 'MISSING_MODEL', 0)
      }
      setConnectionState('testing')
      setLastErrorCode('')
      try {
        const result = await requestConnectionTest({
          apiKey: key,
          capability,
          providerId: target.providerId,
          baseUrl: target.baseUrl,
          modelId: target.modelId,
        })
        setConnectionState('connected')
        setLastTest(result)
        return result
      } catch (error) {
        setConnectionState('error')
        setLastTest(null)
        setLastErrorCode(error instanceof AIServiceError ? error.code : 'TEST_ERROR')
        throw error
      }
    },
    [keyFor, resolveTestConfig],
  )

  const fetchModels = useCallback(
    async (
      capability: AICapability,
      candidateKey?: string,
      override?: AICapabilityConfig,
    ): Promise<ModelOption[]> => {
      const target = resolveTestConfig(capability, override)
      const key = (candidateKey ?? keyFor(capability)).trim()
      if (!key) throw new AIServiceError('请先填写 API Key。', 'MISSING_KEY', 0)
      if (!target.baseUrl.trim()) {
        throw new AIServiceError('请先填写接口地址（Base URL）。', 'INVALID_BASE_URL', 0)
      }
      return requestModelList({
        apiKey: key,
        providerId: target.providerId,
        baseUrl: target.baseUrl,
      })
    },
    [keyFor, resolveTestConfig],
  )

  const markAnalysisSuccess = useCallback(() => {
    setConnectionState('connected')
    setLastErrorCode('')
  }, [])

  const markAnalysisError = useCallback((code?: string) => {
    setConnectionState('error')
    setLastErrorCode(code || 'AI_ERROR')
  }, [])

  const resetConnectionState = useCallback(() => {
    setConnectionState('idle')
    setLastTest(null)
    setLastErrorCode('')
  }, [])

  const chatKey = keyFor('chat')
  const isConfigured = config.enabled && isCapabilityReady(activeProfile.chat, chatKey)
  const asrConfigured = isCapabilityReady(activeProfile.asr, keyFor('asr'))
  const ttsConfigured = isCapabilityReady(activeProfile.tts, keyFor('tts'))

  const modelStatus: AIModelStatus = useMemo(() => {
    if (!config.enabled || activeProfile.chat.providerId === 'local') return 'local'
    if (!chatKey || !isConfigured) {
      return locked ? 'locked' : chatKey ? 'configured' : 'unconfigured'
    }
    if (connectionState === 'error') return 'error'
    if (connectionState === 'connected') return 'connected'
    return 'configured'
  }, [activeProfile.chat.providerId, chatKey, config.enabled, connectionState, isConfigured, locked])

  const value: AISettingsContextValue = {
    config,
    activeProfile,
    chat: activeProfile.chat,
    asr: activeProfile.asr,
    tts: activeProfile.tts,
    keys,
    apiKey: chatKey,
    hasStoredSecret,
    locked,
    ready,
    modelStatus,
    isConfigured,
    asrConfigured,
    ttsConfigured,
    connectionState,
    isTesting: connectionState === 'testing',
    lastTest,
    lastErrorCode,
    keyFor,
    saveConfig,
    saveMemorySecret,
    saveEncryptedSecret,
    unlock,
    lock,
    clearSavedKey,
    testConnection,
    fetchModels,
    markAnalysisSuccess,
    markAnalysisError,
    resetConnectionState,
  }

  return <AISettingsContext.Provider value={value}>{children}</AISettingsContext.Provider>
}

export function useAISettings(): AISettingsContextValue {
  const context = useContext(AISettingsContext)
  if (!context) throw new Error('useAISettings 必须在 AISettingsProvider 内使用')
  return context
}

export type { AIConfigStorageMode }
