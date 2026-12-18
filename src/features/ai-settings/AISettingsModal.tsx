import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mic,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react'
import { useAISettings } from './AISettingsContext'
import { AIStatusPill } from './AIStatusPill'
import {
  PROVIDER_TEMPLATES,
  createCapabilityConfig,
  createProfile,
  getProviderName,
  maskApiKey,
} from './providers'
import {
  CAPABILITY_HINTS,
  CAPABILITY_LABELS,
  type AICapability,
  type AICapabilityConfig,
  type AIConfigStorageMode,
  type AIProfile,
  type AIProviderId,
  type AIModelStatus,
  type TestConnectionResult,
} from './types'
import { AIServiceError } from '../ai-import/aiClient'

interface AISettingsModalProps {
  open: boolean
  onClose: () => void
}

function errorHint(code: string): string {
  switch (code) {
    case 'MISSING_KEY':
      return '请先粘贴完整的 API Key，再点击测试连接。'
    case 'INVALID_KEY':
      return 'Key 无效或已失效：请确认 Key 已完整复制，且没有在服务商控制台被删除或禁用。'
    case 'INVALID_BASE_URL':
      return '接口地址错误：请填写完整的 Base URL，例如 https://api.deepseek.com/v1。'
    case 'BASE_URL_ERROR':
      return '地址错误：该 Base URL 下没有找到标准接口，请检查是否少了 /v1 或使用了错误的路径。'
    case 'MISSING_MODEL':
      return '请填写或从模型列表中重新选择模型名。'
    case 'MODEL_UNAVAILABLE':
      return '模型不存在：当前服务商的模型列表中没有这个模型，请点“拉取模型”重新选择。'
    case 'TTS_UNSUPPORTED':
      return '该服务商或模型不支持语音合成，请换用支持 /audio/speech 的服务商（如 OpenAI 兼容中转站）。'
    case 'ASR_UNSUPPORTED':
      return '该服务商或模型不支持语音识别，请换用支持 /audio/transcriptions 的服务商。'
    case 'TTS_ERROR':
      return '语音合成失败：请确认模型名、音色是否被服务商支持。'
    case 'ASR_ERROR':
      return '语音识别失败：请确认模型名是否正确，或换用其他识别服务商。'
    case 'RATE_LIMITED':
      return '请求频率超限，请等待约 1 分钟后重试。'
    case 'NETWORK_ERROR':
      return '网络问题：请检查网络；如果部署在公网，请确认服务端能访问该服务商。'
    case 'TIMEOUT':
      return '响应超时：请稍后重试，或换用响应更快的服务商。'
    case 'SERVICE_UNAVAILABLE':
      return '当前页面没有可用的 /api/ai 服务端，请使用 npm run dev 或部署到 Vercel。'
    case 'INVALID_RESPONSE':
      return '服务商返回格式异常，请重新测试；如果持续出现，可稍后再试。'
    default:
      return '请检查 API Key、接口地址、模型名和网络后重试。'
  }
}

const TTS_VOICES = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']

function capabilityReady(capability: AICapabilityConfig, key: string): boolean {
  return Boolean(
    capability.enabled &&
      capability.providerId !== 'local' &&
      capability.baseUrl &&
      capability.modelId &&
      key,
  )
}

export function AISettingsModal({ open, onClose }: AISettingsModalProps) {
  const ai = useAISettings()
  const [enabled, setEnabled] = useState(ai.config.enabled)
  const [profiles, setProfiles] = useState<AIProfile[]>(ai.config.profiles)
  const [activeId, setActiveId] = useState(ai.config.activeProfileId)
  const [keysDraft, setKeysDraft] = useState(ai.keys)
  const [keyEdits, setKeyEdits] = useState<Partial<Record<AICapability, string>>>({})
  const [showKey, setShowKey] = useState<Partial<Record<AICapability, boolean>>>({})
  const [tab, setTab] = useState<AICapability>('chat')
  const [storageMode, setStorageMode] = useState<AIConfigStorageMode>(ai.config.storageMode)
  const [browserVoiceName, setBrowserVoiceName] = useState(ai.config.browserVoiceName)
  const [browserRate, setBrowserRate] = useState(ai.config.browserRate)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [acknowledged, setAcknowledged] = useState(Boolean(ai.apiKey))
  const [unlockPassword, setUnlockPassword] = useState('')
  const [unlocking, setUnlocking] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [tests, setTests] = useState<Partial<Record<AICapability, TestConnectionResult>>>({})
  const [testErrors, setTestErrors] = useState<
    Partial<Record<AICapability, { message: string; code: string }>>
  >({})
  const [testingCap, setTestingCap] = useState<AICapability | null>(null)
  const [modelOptions, setModelOptions] = useState<Partial<Record<AICapability, string[]>>>({})
  const [loadingModels, setLoadingModels] = useState<AICapability | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [helpOpen, setHelpOpen] = useState(false)

  const activeProfile = profiles.find((profile) => profile.id === activeId) ?? profiles[0]
  const activeIndex = profiles.findIndex((profile) => profile.id === activeId)
  const profileKeys = keysDraft[activeProfile?.id ?? ''] ?? {}
  const effectiveKey = (capability: AICapability) =>
    (keyEdits[capability]?.trim() || profileKeys[capability] || '').trim()

  useEffect(() => {
    if (!open) return
    setEnabled(ai.config.enabled)
    setProfiles(ai.config.profiles)
    setActiveId(ai.config.activeProfileId)
    setKeysDraft(ai.keys)
    setKeyEdits({})
    setShowKey({})
    setTab('chat')
    setStorageMode(ai.config.storageMode)
    setBrowserVoiceName(ai.config.browserVoiceName)
    setBrowserRate(ai.config.browserRate)
    setAcknowledged(Boolean(ai.apiKey))
    setUnlockPassword('')
    setPassword('')
    setConfirmPassword('')
    setConfirmClear(false)
    setTests(ai.lastTest ? { [ai.lastTest.capability]: ai.lastTest } : {})
    setTestErrors({})
    setModelOptions({})
    setError('')
    setNotice('')
    // 仅在打开时同步一次，避免用户编辑时被全局状态覆盖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    const loadVoices = () => {
      try {
        setVoices(window.speechSynthesis?.getVoices() ?? [])
      } catch {
        setVoices([])
      }
    }
    loadVoices()
    window.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis?.removeEventListener?.('voiceschanged', loadVoices)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  // 解锁或清除后同步内存中的密钥草稿
  useEffect(() => {
    if (!open || ai.locked) return
    setKeysDraft(ai.keys)
  }, [ai.keys, ai.locked, open])

  if (!open || !activeProfile) return null

  const capabilityConfig = (capability: AICapability) => activeProfile[capability]
  const chatKey = effectiveKey('chat')

  const draftStatus: AIModelStatus = !enabled || activeProfile.chat.providerId === 'local'
    ? 'local'
    : !chatKey
      ? ai.locked
        ? 'locked'
        : 'unconfigured'
      : ai.connectionState === 'error'
        ? 'error'
        : ai.connectionState === 'connected'
          ? 'connected'
          : 'configured'

  const updateProfile = (updater: (profile: AIProfile) => AIProfile) => {
    setProfiles((current) =>
      current.map((profile) => (profile.id === activeProfile.id ? updater(profile) : profile)),
    )
  }

  const updateCapability = (capability: AICapability, patch: Partial<AICapabilityConfig>) => {
    updateProfile((profile) => ({
      ...profile,
      [capability]: { ...profile[capability], ...patch },
    }))
    setTests((current) => ({ ...current, [capability]: undefined }))
    setTestErrors((current) => ({ ...current, [capability]: undefined }))
    setError('')
    setNotice('')
  }

  const handleProviderSelect = (capability: AICapability, providerId: AIProviderId) => {
    const base = createCapabilityConfig(providerId, capability)
    updateCapability(capability, {
      providerId,
      baseUrl: base.baseUrl,
      modelId: base.modelId,
      enabled: providerId !== 'local',
    })
    setModelOptions((current) => ({ ...current, [capability]: undefined }))
  }

  const handleKeyEdit = (capability: AICapability, value: string) => {
    setKeyEdits((current) => ({ ...current, [capability]: value }))
    setTests((current) => ({ ...current, [capability]: undefined }))
    setTestErrors((current) => ({ ...current, [capability]: undefined }))
    setError('')
  }

  const handleProfileSwitch = (id: string) => {
    setActiveId(id)
    setKeyEdits({})
    setShowKey({})
    setTests({})
    setTestErrors({})
    setModelOptions({})
    setError('')
    setNotice('')
  }

  const handleAddProfile = () => {
    const next = createProfile(`配置 ${profiles.length + 1}`)
    setProfiles((current) => [...current, next])
    setActiveId(next.id)
    setKeyEdits({})
    setTests({})
    setTestErrors({})
    setNotice('已新建一套配置，填写服务商和 Key 后保存即可切换使用。')
  }

  const handleDeleteProfile = () => {
    if (profiles.length <= 1) {
      setError('至少保留一套配置。')
      return
    }
    const nextProfiles = profiles.filter((profile) => profile.id !== activeProfile.id)
    const nextKeys = { ...keysDraft }
    delete nextKeys[activeProfile.id]
    setProfiles(nextProfiles)
    setKeysDraft(nextKeys)
    setActiveId(nextProfiles[0].id)
    setKeyEdits({})
    setNotice('已删除当前配置。')
  }

  const handleRenameProfile = (name: string) => {
    updateProfile((profile) => ({ ...profile, name: name.slice(0, 20) }))
  }

  const handleTest = async (capability: AICapability) => {
    const target = capabilityConfig(capability)
    const key = effectiveKey(capability)
    setError('')
    setNotice('')
    if (!enabled) {
      setError('请先开启“启用 AI 增强服务”。')
      return
    }
    if (target.providerId === 'local') {
      setError(`${CAPABILITY_LABELS[capability]}当前使用本地兜底，不需要测试连接。`)
      return
    }
    if (!key) {
      setTestErrors((current) => ({
        ...current,
        [capability]: { message: '请先填写 API Key。', code: 'MISSING_KEY' },
      }))
      return
    }
    if (!acknowledged) {
      setError('请先阅读并勾选下方的密钥与隐私说明。')
      return
    }
    setTestingCap(capability)
    try {
      const result = await ai.testConnection(capability, key, target)
      setTests((current) => ({ ...current, [capability]: result }))
      setTestErrors((current) => ({ ...current, [capability]: undefined }))
      setNotice(`${CAPABILITY_LABELS[capability]}连接成功，延迟 ${result.latencyMs} ms。`)
    } catch (testError) {
      setTests((current) => ({ ...current, [capability]: undefined }))
      setTestErrors((current) => ({
        ...current,
        [capability]: {
          message: testError instanceof Error ? testError.message : '测试失败，请稍后重试。',
          code:
            testError instanceof AIServiceError && testError.code
              ? testError.code
              : 'TEST_ERROR',
        },
      }))
    } finally {
      setTestingCap(null)
    }
  }

  const handleFetchModels = async (capability: AICapability) => {
    const target = capabilityConfig(capability)
    const key = effectiveKey(capability)
    if (!enabled || target.providerId === 'local') {
      setError('请选择云端服务商后再拉取模型列表。')
      return
    }
    if (!key) {
      setTestErrors((current) => ({
        ...current,
        [capability]: { message: '请先填写 API Key。', code: 'MISSING_KEY' },
      }))
      return
    }
    setLoadingModels(capability)
    setError('')
    try {
      const list = await ai.fetchModels(capability, key, target)
      setModelOptions((current) => ({ ...current, [capability]: list.map((item) => item.id) }))
      if (!list.length) {
        setError('服务商没有返回模型列表，可以手动填写模型名。')
      } else if (!target.modelId) {
        updateCapability(capability, { modelId: list[0].id })
      }
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : '拉取模型列表失败。')
    } finally {
      setLoadingModels(null)
    }
  }

  const handleUnlock = async () => {
    setError('')
    setNotice('')
    if (!unlockPassword.trim()) {
      setError('请输入解锁密码。')
      return
    }
    setUnlocking(true)
    try {
      await ai.unlock(unlockPassword)
      setUnlockPassword('')
      setAcknowledged(true)
      setNotice('已解锁保存在本机的加密密钥。')
    } catch (unlockError) {
      setError(unlockError instanceof Error ? unlockError.message : '解锁失败，请重试。')
    } finally {
      setUnlocking(false)
    }
  }

  const buildNextConfig = (): {
    nextProfiles: AIProfile[]
    nextKeys: typeof keysDraft
    active: AIProfile
  } => {
    const nextProfiles = profiles.map((profile) => {
      const sourceKeys = keysDraft[profile.id] ?? {}
      const applyEdits = profile.id === activeProfile.id
      const nextKeysForProfile = {
        chat: ((applyEdits ? keyEdits.chat : '')?.trim() || sourceKeys.chat || '').trim(),
        asr: ((applyEdits ? keyEdits.asr : '')?.trim() || sourceKeys.asr || '').trim(),
        tts: ((applyEdits ? keyEdits.tts : '')?.trim() || sourceKeys.tts || '').trim(),
      }
      return { profile, nextKeysForProfile }
    })
    const nextKeys = { ...keysDraft }
    for (const item of nextProfiles) {
      nextKeys[item.profile.id] = item.nextKeysForProfile
    }
    const active = nextProfiles.find((item) => item.profile.id === activeProfile.id)?.profile ??
      nextProfiles[0].profile
    return { nextProfiles: nextProfiles.map((item) => item.profile), nextKeys, active }
  }

  const handleApplyProfile = () => {
    const { nextProfiles, nextKeys, active } = buildNextConfig()
    const nextConfig = {
      enabled,
      providerId: active.chat.providerId,
      modelId: active.chat.modelId,
      activeProfileId: active.id,
      profiles: nextProfiles,
      storageMode,
      browserVoiceName,
      browserRate,
    }
    if (ai.hasStoredSecret) {
      ai.saveConfig({ ...nextConfig, storageMode: ai.config.storageMode })
    } else {
      void ai.saveMemorySecret(nextKeys, nextConfig)
    }
    setNotice(`已切换并应用「${active.name}」。`)
    setError('')
  }

  const handleSave = async () => {
    setError('')
    setNotice('')
    if (enabled) {
      for (const capability of ['chat', 'asr', 'tts'] as const) {
        const config = activeProfile[capability]
        if (config.providerId === 'local' || !config.enabled) continue
        // 未填写 Key 视为该类能力暂不启用，自动降级本地模式，不阻塞保存
        if (!effectiveKey(capability)) continue
        if (!config.baseUrl.trim()) {
          setTab(capability)
          setError(`${CAPABILITY_LABELS[capability]}：请填写接口地址（Base URL）。`)
          return
        }
        if (!config.modelId.trim()) {
          setTab(capability)
          setError(`${CAPABILITY_LABELS[capability]}：请填写或选择模型名。`)
          return
        }
      }
      if (!acknowledged) {
        setError('请先阅读并勾选密钥与隐私说明。')
        return
      }
    }

    const { nextProfiles, nextKeys, active } = buildNextConfig()
    const nextConfig = {
      enabled,
      providerId: active.chat.providerId,
      modelId: active.chat.modelId,
      activeProfileId: active.id,
      profiles: nextProfiles,
      storageMode,
      browserVoiceName,
      browserRate,
    }

    const hasAnyKey = Object.values(nextKeys).some((item) =>
      Boolean(item.chat || item.asr || item.tts),
    )

    if (ai.locked && !hasAnyKey) {
      setError('已保存加密密钥，请先解锁；或点击“清除已保存密钥”后重新配置。')
      return
    }

    setSaving(true)
    try {
      if (!hasAnyKey) {
        await ai.saveMemorySecret(nextKeys, { ...nextConfig, storageMode: 'memory' })
        onClose()
        return
      }
      if (storageMode === 'encrypted') {
        const keysChanged = JSON.stringify(nextKeys) !== JSON.stringify(ai.keys)
        if (ai.hasStoredSecret && !keysChanged) {
          ai.saveConfig({ ...nextConfig, storageMode: 'encrypted' })
        } else {
          if (password.length < 6) {
            setError('密钥有变更，请设置至少 6 位的解锁密码。')
            return
          }
          if (password !== confirmPassword) {
            setError('两次输入的解锁密码不一致。')
            return
          }
          await ai.saveEncryptedSecret(nextKeys, password, nextConfig)
        }
      } else {
        await ai.saveMemorySecret(nextKeys, { ...nextConfig, storageMode: 'memory' })
      }
      onClose()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  const handleLock = () => {
    ai.lock()
    setKeysDraft({})
    setKeyEdits({})
    setPassword('')
    setConfirmPassword('')
    setUnlockPassword('')
    setNotice(ai.hasStoredSecret ? '已立即锁定，需要解锁密码才能继续使用。' : '已清除本次使用的密钥。')
    setError('')
  }

  const handleClearSaved = async () => {
    try {
      await ai.clearSavedKey()
      setKeysDraft({})
      setKeyEdits({})
      setConfirmClear(false)
      setPassword('')
      setConfirmPassword('')
      setUnlockPassword('')
      setNotice('已清除本机保存的加密密钥。')
      setError('')
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : '清除失败，请重试。')
    }
  }

  const renderCapabilityStatus = (capability: AICapability) => {
    const config = activeProfile[capability]
    const key = effectiveKey(capability)
    const ready = capabilityReady(config, key)
    if (config.providerId === 'local' || !config.enabled) {
      return capability === 'chat' ? '本地规则模式' : '浏览器兜底'
    }
    if (!ready) return '待补全配置'
    return `${getProviderName(config.providerId)} · ${config.modelId}`
  }

  const renderKeyInput = (capability: AICapability) => {
    const savedKey = profileKeys[capability] || ''
    const isEditing = Boolean(keyEdits[capability])
    const display = isEditing ? keyEdits[capability] ?? '' : savedKey
    return (
      <div>
        <div className="relative">
          <input
            type={showKey[capability] ? 'text' : 'password'}
            className="input pr-12 font-mono text-[13px]"
            value={display}
            autoComplete="off"
            spellCheck={false}
            placeholder={savedKey ? `已保存 ${maskApiKey(savedKey)}，留空保持不变` : '粘贴你的 API Key'}
            onChange={(event) => handleKeyEdit(capability, event.target.value)}
          />
          <button
            type="button"
            aria-label={showKey[capability] ? '隐藏密钥' : '显示密钥'}
            onClick={() =>
              setShowKey((current) => ({ ...current, [capability]: !current[capability] }))
            }
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink"
          >
            {showKey[capability] ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {savedKey && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-steel/70">
            <ShieldCheck size={11} />
            本机已保存 {maskApiKey(savedKey)}
            {isEditing && <span className="text-aqua-dim">· 保存后将替换为新的 Key</span>}
          </p>
        )}
      </div>
    )
  }

  const renderProviderGrid = (capability: AICapability) => {
    const current = activeProfile[capability]
    const items: Array<{ id: AIProviderId; name: string; note: string }> = [
      {
        id: 'local',
        name: capability === 'chat' ? '本地规则模式' : '浏览器兜底',
        note:
          capability === 'chat'
            ? '不需要 Key，语音、计时、记录全部可用'
            : capability === 'asr'
              ? '使用浏览器语音识别，兼容性最好'
              : '使用浏览器合成音，自动选择自然中文音色',
      },
      ...PROVIDER_TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        note: template.note ?? `OpenAI 兼容接口 · ${template.baseUrl}`,
      })),
    ]
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => {
          const active = current.providerId === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleProviderSelect(capability, item.id)}
              className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? 'border-aqua-dim/45 bg-aqua/[0.06] shadow-sm'
                  : 'border-ink/[0.09] bg-white hover:border-ink/25'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                    active
                      ? 'border-aqua-dim bg-aqua-dim text-white'
                      : 'border-ink/20 text-transparent'
                  }`}
                >
                  <CheckCircle2 size={11} strokeWidth={3} />
                </span>
                <span className="text-[12px] font-medium text-ink">{item.name}</span>
              </div>
              <p className="mt-1 line-clamp-2 pl-6 text-[10px] leading-relaxed text-steel">
                {item.note}
              </p>
            </button>
          )
        })}
      </div>
    )
  }

  const renderCapabilityPanel = (capability: AICapability) => {
    const config = activeProfile[capability]
    const isLocal = config.providerId === 'local'
    const template = PROVIDER_TEMPLATES.find((item) => item.id === config.providerId)
    const options = modelOptions[capability] ?? []
    const test = tests[capability]
    const testError = testErrors[capability]

    return (
      <div>
        <div className="flex items-start justify-between gap-3 rounded-xl border border-ink/[0.08] bg-mist/50 px-3.5 py-3">
          <div>
            <p className="text-[12px] font-medium text-ink">
              {CAPABILITY_HINTS[capability]}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-steel">
              当前：{renderCapabilityStatus(capability)}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!isLocal && config.enabled}
            onClick={() => {
              if (isLocal) {
                handleProviderSelect(capability, capability === 'chat' ? 'zhipu' : 'openai')
              } else {
                updateCapability(capability, { enabled: !config.enabled })
              }
            }}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${
              !isLocal && config.enabled ? 'bg-aqua-dim' : 'bg-ink/15'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition ${
                !isLocal && config.enabled ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        <div className="mt-3">{renderProviderGrid(capability)}</div>

        {!isLocal && (
          <div className="mt-3 space-y-3">
            <div>
              <label className="label text-[11px]" htmlFor={`ai-base-${capability}`}>
                接口地址（Base URL）
              </label>
              <input
                id={`ai-base-${capability}`}
                className="input font-mono text-[12px]"
                value={config.baseUrl}
                spellCheck={false}
                placeholder="https://api.example.com/v1"
                onChange={(event) =>
                  updateCapability(capability, { baseUrl: event.target.value.trim() })
                }
              />
              <p className="mt-1 text-[10px] text-steel/70">
                {template?.keyUrl ? (
                  <a
                    href={template.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-aqua-dim underline-offset-2 hover:underline"
                  >
                    前往 {template.name} 获取 API Key
                    <ExternalLink size={10} />
                  </a>
                ) : (
                  '中转站会经手请求内容，请勿发送敏感数据。'
                )}
              </p>
            </div>

            <div>
              <label className="label text-[11px]">API Key</label>
              {renderKeyInput(capability)}
            </div>

            <div>
              <div className="flex items-end justify-between gap-2">
                <label className="label text-[11px]" htmlFor={`ai-model-${capability}`}>
                  模型名
                </label>
                <button
                  type="button"
                  onClick={() => void handleFetchModels(capability)}
                  disabled={loadingModels !== null}
                  className="inline-flex items-center gap-1 text-[10px] text-aqua-dim underline-offset-2 hover:underline disabled:opacity-50"
                >
                  {loadingModels === capability ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <RefreshCw size={11} />
                  )}
                  拉取模型列表
                </button>
              </div>
              <div className="mt-1 flex gap-2">
                <input
                  id={`ai-model-${capability}`}
                  className="input min-w-0 flex-1 font-mono text-[12px]"
                  value={config.modelId}
                  spellCheck={false}
                  placeholder={
                    capability === 'chat'
                      ? '例如 deepseek-chat'
                      : capability === 'asr'
                        ? '例如 whisper-1'
                        : '例如 tts-1'
                  }
                  onChange={(event) =>
                    updateCapability(capability, { modelId: event.target.value.trim() })
                  }
                />
                {options.length > 0 && (
                  <select
                    aria-label="从模型列表选择"
                    className="input w-[42%] text-[11px]"
                    value=""
                    onChange={(event) => {
                      if (event.target.value) {
                        updateCapability(capability, { modelId: event.target.value })
                      }
                    }}
                  >
                    <option value="">选择已拉取模型…</option>
                    {options.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {capability === 'tts' && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="label text-[10px]" htmlFor="ai-tts-voice">
                      云端音色
                    </label>
                    <select
                      id="ai-tts-voice"
                      className="input text-[11px]"
                      value={
                        TTS_VOICES.includes(activeProfile.ttsVoice)
                          ? activeProfile.ttsVoice
                          : 'custom'
                      }
                      onChange={(event) => {
                        if (event.target.value === 'custom') return
                        updateProfile((profile) => ({
                          ...profile,
                          ttsVoice: event.target.value,
                        }))
                      }}
                    >
                      {TTS_VOICES.map((voice) => (
                        <option key={voice} value={voice}>
                          {voice}
                        </option>
                      ))}
                      {!TTS_VOICES.includes(activeProfile.ttsVoice) && (
                        <option value="custom">自定义：{activeProfile.ttsVoice}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="label text-[10px]" htmlFor="ai-tts-rate">
                      语速 {activeProfile.ttsRate.toFixed(1)}x
                    </label>
                    <input
                      id="ai-tts-rate"
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={activeProfile.ttsRate}
                      onChange={(event) =>
                        updateProfile((profile) => ({
                          ...profile,
                          ttsRate: Number(event.target.value),
                        }))
                      }
                      className="mt-2 w-full accent-[#1F8F8A]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTest(capability)}
                disabled={testingCap !== null || saving}
                className="btn-outline px-3.5 py-2 text-[11px]"
              >
                {testingCap === capability ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <RefreshCw size={13} />
                )}
                {testingCap === capability ? '正在测试…' : `一键测试${CAPABILITY_LABELS[capability]}连接`}
              </button>
              <span className="text-[10px] text-steel/60">测试不会发送任何实验文档。</span>
            </div>

            {test && (
              <div className="rounded-xl border border-[#2F9E6E]/30 bg-[#F3FBF7] px-3.5 py-3">
                <p className="flex items-center gap-2 text-[12px] font-medium text-[#237552]">
                  <CheckCircle2 size={14} />
                  连接成功 · 延迟 {test.latencyMs} ms
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-[#237552]/80">
                  {test.providerName} · {test.modelId}
                  {test.reply ? ` · ${test.reply}` : ''}
                </p>
              </div>
            )}

            {testError && (
              <div className="rounded-xl border border-coral/30 bg-coral/[0.06] px-3.5 py-3">
                <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[#A83C32]">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  {testError.message}
                </p>
                <p className="mt-1.5 pl-6 text-[10px] leading-relaxed text-[#A83C32]/75">
                  {errorHint(testError.code)}
                </p>
              </div>
            )}
          </div>
        )}

        {isLocal && (
          <div className="mt-3 rounded-xl border border-ink/[0.08] bg-mist/50 px-3.5 py-3 text-[11px] leading-relaxed text-steel">
            {capability === 'chat'
              ? '本地规则模式不需要 API Key：语音指令、计时、记录和生成记录全部可用，界面显示“本地模式 · 已就绪”。'
              : capability === 'asr'
                ? '未配置云端识别时，使用浏览器语音识别兜底，状态栏会标注“浏览器识别”。'
                : '未配置云端合成时，使用浏览器语音合成兜底，自动选择自然中文音色并微调语速。'}
          </div>
        )}
      </div>
    )
  }

  const zhVoices = voices.filter((voice) => /^zh/i.test(voice.lang))

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-stretch justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI 服务商与语音设置"
      data-ai-settings="open"
    >
      <button
        type="button"
        aria-label="关闭设置"
        onClick={onClose}
        className="absolute inset-0 bg-deep/60 backdrop-blur-[2px]"
      />
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white text-ink shadow-instrument sm:h-auto sm:max-h-[92vh] sm:max-w-[820px] sm:rounded-2xl sm:border sm:border-ink/10">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-ink/[0.08] px-4 py-4 sm:px-7 sm:py-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-aqua-dim/25 bg-gradient-to-br from-aqua/15 via-[#EAF1FF] to-[#F2EDFF] text-aqua-dim">
              <KeyRound size={19} strokeWidth={1.7} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink sm:text-xl">
                AI 服务商与语音设置
              </h2>
              <p className="mt-0.5 text-[11px] leading-relaxed text-steel sm:text-xs">
                自带 Key 的可选增强：不填 Key 也能使用全部基础功能。
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <AIStatusPill status={draftStatus} className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭设置"
              className="rounded-full p-2 text-steel transition hover:bg-ink/5 hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6">
          {/* 总览 */}
          <div className="rounded-xl border border-ink/[0.08] bg-mist/60 px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-ink">当前状态</p>
                <p className="mt-1 text-[11px] leading-relaxed text-steel">
                  {draftStatus === 'connected'
                    ? '增强模式已连接，对话模型可用'
                    : draftStatus === 'configured'
                      ? '已填写 Key，建议分别测试三类能力'
                      : draftStatus === 'locked'
                        ? '已保存加密密钥，需要输入解锁密码'
                        : draftStatus === 'error'
                          ? '最近一次连接失败，请查看具体原因'
                          : '本地模式 · 已就绪，语音、计时、记录全部可用'}
                </p>
              </div>
              <AIStatusPill status={draftStatus} />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {(['chat', 'asr', 'tts'] as const).map((capability) => (
                <div
                  key={capability}
                  className="rounded-lg border border-ink/[0.07] bg-white px-3 py-2"
                >
                  <p className="text-[10px] tracking-wide text-steel">
                    {CAPABILITY_LABELS[capability]}
                  </p>
                  <p className="mt-1 truncate text-[11px] font-medium text-ink">
                    {renderCapabilityStatus(capability)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 启用开关 */}
          <section className="mt-4 rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <Sparkles size={15} className="text-aqua-dim" />
                  启用 AI 增强服务（可选）
                </p>
                <p className="mt-1.5 max-w-lg text-[11px] leading-relaxed text-steel">
                  不填 Key 时自动使用本地规则模式，语音指令、计时、记录、生成记录全部可用。配置 Key 后可解锁智能导入、自然语言理解和云端语音。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => {
                  setEnabled((value) => !value)
                  setTests({})
                  setTestErrors({})
                  setError('')
                  setNotice('')
                }}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  enabled ? 'bg-aqua-dim' : 'bg-ink/15'
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition ${
                    enabled ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* 多套配置 */}
          <section className="mt-4 rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.2em] text-steel">
                  <Layers size={12} />
                  配置方案
                </p>
                <h3 className="mt-1 text-[14px] font-semibold text-ink">保存多套配置并一键切换</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddProfile}
                  className="btn-outline px-2.5 py-1.5 text-[11px]"
                >
                  <Plus size={12} />
                  新建
                </button>
                <button
                  type="button"
                  onClick={handleApplyProfile}
                  className="btn-primary px-2.5 py-1.5 text-[11px]"
                >
                  <Save size={12} />
                  一键应用
                </button>
                <button
                  type="button"
                  onClick={handleDeleteProfile}
                  disabled={profiles.length <= 1}
                  className="btn-ghost px-2.5 py-1.5 text-[11px] text-[#A83C32] disabled:opacity-40"
                >
                  <Trash2 size={12} />
                  删除
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {profiles.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleProfileSwitch(profile.id)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] transition ${
                    profile.id === activeProfile.id
                      ? 'border-aqua-dim/50 bg-aqua/[0.08] font-medium text-ink'
                      : 'border-ink/10 text-steel hover:border-ink/25'
                  }`}
                >
                  {profile.name}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="text-[10px] text-steel" htmlFor="ai-profile-name">
                当前配置名称
              </label>
              <input
                id="ai-profile-name"
                className="input max-w-[220px] py-2 text-[12px]"
                value={activeProfile.name}
                onChange={(event) => handleRenameProfile(event.target.value)}
              />
              <span className="text-[10px] text-steel/60">
                第 {activeIndex + 1} / {profiles.length} 套 · 保存后其余设备不会同步
              </span>
            </div>
          </section>

          {/* 三类能力 */}
          <section className="mt-4 rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] tracking-[0.2em] text-steel">能力配置</p>
                <h3 className="mt-1 text-[14px] font-semibold text-ink">
                  对话、识别、合成可混搭不同服务商
                </h3>
              </div>
              <p className="text-[10px] text-steel/60">某类未配置时自动降级为本地模式</p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-mist/70 p-1">
              {(['chat', 'asr', 'tts'] as const).map((capability) => {
                const active = tab === capability
                return (
                  <button
                    key={capability}
                    type="button"
                    onClick={() => setTab(capability)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] transition ${
                      active ? 'bg-white font-medium text-ink shadow-sm' : 'text-steel'
                    }`}
                  >
                    {capability === 'chat' ? (
                      <Sparkles size={13} />
                    ) : capability === 'asr' ? (
                      <Mic size={13} />
                    ) : (
                      <Volume2 size={13} />
                    )}
                    {CAPABILITY_LABELS[capability]}
                  </button>
                )
              })}
            </div>
            <div className="mt-3">{renderCapabilityPanel(tab)}</div>
          </section>

          {/* 浏览器兜底语音 */}
          <section className="mt-4 rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
            <p className="font-mono text-[10px] tracking-[0.2em] text-steel">语音设置</p>
            <h3 className="mt-1 text-[14px] font-semibold text-ink">
              浏览器兜底音色与语速
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-steel">
              未配置云端语音合成时使用。识别模式由上方“语音识别”配置自动决定：配置后优先云端分段流式识别，否则浏览器识别并标注模式。
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label text-[11px]" htmlFor="ai-browser-voice">
                  浏览器音色
                </label>
                <select
                  id="ai-browser-voice"
                  className="input text-[12px]"
                  value={browserVoiceName}
                  onChange={(event) => setBrowserVoiceName(event.target.value)}
                >
                  <option value="">自动选择最自然的中文音色</option>
                  {zhVoices.map((voice) => (
                    <option key={voice.name} value={voice.name}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label text-[11px]" htmlFor="ai-browser-rate">
                  语速 {browserRate.toFixed(2)}x
                </label>
                <input
                  id="ai-browser-rate"
                  type="range"
                  min={0.7}
                  max={1.3}
                  step={0.02}
                  value={browserRate}
                  onChange={(event) => setBrowserRate(Number(event.target.value))}
                  className="mt-2 w-full accent-[#1F8F8A]"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  const utterance = new SpeechSynthesisUtterance('好的，下一步。')
                  utterance.lang = 'zh-CN'
                  utterance.rate = browserRate
                  const selected = voices.find((voice) => voice.name === browserVoiceName)
                  if (selected) utterance.voice = selected
                  window.speechSynthesis?.cancel()
                  window.speechSynthesis?.speak(utterance)
                } catch {
                  // 忽略试听失败
                }
              }}
              className="btn-outline mt-3 px-3 py-2 text-[11px]"
            >
              <Volume2 size={12} />
              试听兜底播报
            </button>
          </section>

          {/* 密钥保存方式 */}
          <section className="mt-4 rounded-xl border border-ink/[0.08] bg-white p-4 sm:p-5">
            <p className="font-mono text-[10px] tracking-[0.2em] text-steel">保存方式</p>
            <h3 className="mt-1 text-[14px] font-semibold text-ink">Key 保存在哪里</h3>

            {ai.locked && (
              <div className="mt-3 rounded-xl border border-amber/30 bg-amber/[0.06] p-3.5">
                <p className="flex items-center gap-2 text-[12px] font-medium text-[#8A5A12]">
                  <Lock size={14} />
                  已保存加密密钥，需要解锁
                </p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="password"
                    className="input py-2.5 text-sm"
                    value={unlockPassword}
                    autoComplete="current-password"
                    placeholder="输入解锁密码"
                    onChange={(event) => setUnlockPassword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void handleUnlock()
                    }}
                  />
                  <button
                    type="button"
                    className="btn-primary shrink-0 px-4 py-2.5 text-xs"
                    disabled={unlocking}
                    onClick={() => void handleUnlock()}
                  >
                    {unlocking ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                    解锁
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmClear((value) => !value)}
                  className="mt-2 text-[10px] text-steel underline-offset-2 hover:underline"
                >
                  忘记密码？清除已保存密钥并重新配置
                </button>
              </div>
            )}

            <div className="mt-3 grid gap-2">
              <button
                type="button"
                onClick={() => setStorageMode('memory')}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  storageMode === 'memory'
                    ? 'border-aqua-dim/45 bg-aqua/[0.06]'
                    : 'border-ink/[0.09] hover:border-ink/25'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-3.5 w-3.5 rounded-full border ${
                      storageMode === 'memory' ? 'border-[5px] border-aqua-dim' : 'border-ink/25'
                    }`}
                  />
                  <span className="text-[12px] font-medium text-ink">仅本次使用（推荐）</span>
                </div>
                <p className="mt-1 pl-5 text-[10px] leading-relaxed text-steel">
                  Key 只保存在当前页面内存，刷新或关闭后需要重新输入。
                </p>
              </button>
              <button
                type="button"
                onClick={() => setStorageMode('encrypted')}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  storageMode === 'encrypted'
                    ? 'border-aqua-dim/45 bg-aqua/[0.06]'
                    : 'border-ink/[0.09] hover:border-ink/25'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-3.5 w-3.5 rounded-full border ${
                      storageMode === 'encrypted' ? 'border-[5px] border-aqua-dim' : 'border-ink/25'
                    }`}
                  />
                  <span className="text-[12px] font-medium text-ink">
                    加密保存在当前浏览器
                  </span>
                </div>
                <p className="mt-1 pl-5 text-[10px] leading-relaxed text-steel">
                  所有配置的 Key 合并后用解锁密码派生 AES-GCM 密钥加密，存入 IndexedDB，不上传服务器。
                </p>
              </button>
            </div>

            {storageMode === 'encrypted' && (!ai.hasStoredSecret || password) && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="label text-[11px]" htmlFor="ai-unlock-password">
                    设置解锁密码
                  </label>
                  <input
                    id="ai-unlock-password"
                    type="password"
                    className="input py-2.5 text-sm"
                    value={password}
                    autoComplete="new-password"
                    placeholder="至少 6 位"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
                <div>
                  <label className="label text-[11px]" htmlFor="ai-unlock-confirm">
                    再次输入密码
                  </label>
                  <input
                    id="ai-unlock-confirm"
                    type="password"
                    className="input py-2.5 text-sm"
                    value={confirmPassword}
                    autoComplete="new-password"
                    placeholder="确认解锁密码"
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </div>
                <p className="text-[10px] leading-relaxed text-steel/65 sm:col-span-2">
                  解锁密码不会上传或保存，忘记后只能清除密文并重新配置。
                </p>
              </div>
            )}

            {(ai.hasStoredSecret || Object.keys(ai.keys).length > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/[0.06] pt-3">
                <button
                  type="button"
                  onClick={handleLock}
                  className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-[10px] text-steel hover:border-ink/25 hover:text-ink"
                >
                  <Lock size={11} />
                  立即锁定
                </button>
                {confirmClear ? (
                  <span className="inline-flex flex-wrap items-center gap-2 rounded-full bg-coral/[0.07] px-2.5 py-1.5 text-[10px] text-[#A83C32]">
                    确定清除已保存密钥？
                    <button
                      type="button"
                      onClick={() => void handleClearSaved()}
                      className="font-medium underline underline-offset-2"
                    >
                      确定清除
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="text-steel underline underline-offset-2"
                    >
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-coral/25 bg-white px-3 py-1.5 text-[10px] text-[#A83C32] hover:bg-coral/[0.05]"
                  >
                    <Trash2 size={11} />
                    清除已保存密钥
                  </button>
                )}
              </div>
            )}
          </section>

          {/* 隐私说明 */}
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#8CA6FF]/25 bg-[#F6F8FF] px-3.5 py-3">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#5F7BE0]"
            />
            <span className="text-[10px] leading-relaxed text-steel">
              Key 仅保存在本地浏览器，不会写入服务器日志或数据库。调用时 Key 会经本站同源接口转发给所选服务商；如果使用中转站，中转站会经手请求内容，请勿发送敏感或涉密数据。实验文档分析只发送选中的文本片段。
            </span>
          </label>

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-ink/[0.06] bg-white px-3 py-2.5">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-steel" />
            <p className="text-[10px] leading-relaxed text-steel/80">
              AI 只依据原文整理，不补充剂量、浓度、温度或时间；高风险内容不会生成可执行步骤。语音与记录等基础功能不依赖任何外部服务。
            </p>
          </div>

          {notice && (
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#237552]">
              <CheckCircle2 size={12} />
              {notice}
            </p>
          )}
          {error && (
            <div className="mt-3 rounded-xl border border-coral/30 bg-coral/[0.06] px-3.5 py-3">
              <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[#A83C32]">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                {error}
              </p>
            </div>
          )}

          <div className="mt-4 rounded-lg border border-ink/[0.06] px-3 py-2.5">
            <button
              type="button"
              onClick={() => setHelpOpen((value) => !value)}
              className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium text-ink"
            >
              如何配置中转站 / 自带 Key
              <ChevronDown size={14} className={`text-steel transition ${helpOpen ? 'rotate-180' : ''}`} />
            </button>
            {helpOpen && (
              <ol className="mt-2 space-y-1.5 border-t border-ink/[0.06] pt-2 text-[10px] leading-relaxed text-steel">
                <li>1. 在服务商控制台创建 API Key。</li>
                <li>2. 选择预置服务商模板，接口地址会自动填写；使用中转站时选择“自定义 / 中转站”。</li>
                <li>3. 填写 Base URL（通常以 /v1 结尾）、Key，点击“拉取模型列表”选择模型。</li>
                <li>4. 三类能力分别点击“一键测试连接”，成功后会显示延迟。</li>
                <li>5. 需要多套配置时点“新建”，分别保存后可一键切换。</li>
              </ol>
            )}
          </div>
        </div>

        <footer className="shrink-0 border-t border-ink/[0.08] bg-white/95 px-4 py-3 pb-safe sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-sm text-[10px] leading-relaxed text-steel/65">
              {enabled
                ? '已配置的能力会调用真实服务；未配置的能力自动使用本地或浏览器兜底。'
                : 'AI 增强已关闭，当前全部使用本地规则模式。'}
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className="btn-ghost px-3 py-2.5 text-xs">
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="btn-primary px-5 py-2.5 text-xs"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {saving ? '正在保存…' : '保存设置'}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
