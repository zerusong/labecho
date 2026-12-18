import type {
  AICapability,
  AICapabilityConfig,
  AIProfile,
  AIProviderId,
  AIProviderTemplate,
  AISettingsConfig,
} from './types'

/** 预置服务商模板：选择后自动填充接口地址与常用模型 */
export const PROVIDER_TEMPLATES: AIProviderTemplate[] = [
  {
    id: 'zhipu',
    name: '智谱 AI',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.7-flash', 'glm-4-flash', 'glm-4-air', 'glm-4-plus'],
    keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    note: 'GLM 系列，glm-4.7-flash 为免费模型',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    note: 'OpenAI 兼容接口',
  },
  {
    id: 'qwen',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
    keyUrl: 'https://bailian.console.aliyun.com/',
    note: '阿里云百炼兼容模式',
  },
  {
    id: 'doubao',
    name: '豆包 / 火山引擎',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: ['doubao-1-5-pro-32k-250115'],
    keyUrl: 'https://console.volcengine.com/ark',
    note: '模型名请填写方舟推理接入点 ID（ep- 开头）',
  },
  {
    id: 'kimi',
    name: 'Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k'],
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    note: 'Moonshot 开放平台',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4o'],
    asrModels: ['whisper-1', 'gpt-4o-mini-transcribe'],
    ttsModels: ['tts-1', 'tts-1-hd', 'gpt-4o-mini-tts'],
    keyUrl: 'https://platform.openai.com/api-keys',
    note: '需要可访问 OpenAI 的网络环境',
  },
  {
    id: 'custom',
    name: '自定义 / 中转站',
    baseUrl: '',
    models: [],
    note: '填写中转站提供的 Base URL、API Key 与模型名',
  },
]

export function getProviderTemplate(id: AIProviderId): AIProviderTemplate | null {
  return PROVIDER_TEMPLATES.find((item) => item.id === id) ?? null
}

export function getProviderName(id: AIProviderId): string {
  if (id === 'local') return '本地规则模式'
  return getProviderTemplate(id)?.name ?? '自定义服务'
}

/** 根据能力与服务商生成默认配置 */
export function createCapabilityConfig(
  providerId: AIProviderId = 'zhipu',
  capability: AICapability = 'chat',
): AICapabilityConfig {
  if (providerId === 'local') {
    return { providerId: 'local', baseUrl: '', modelId: '', enabled: false }
  }
  const template = getProviderTemplate(providerId)
  const models =
    capability === 'asr'
      ? template?.asrModels ?? []
      : capability === 'tts'
        ? template?.ttsModels ?? []
        : template?.models ?? []
  return {
    providerId,
    baseUrl: template?.baseUrl ?? '',
    modelId: models[0] ?? '',
    enabled: capability === 'chat' ? providerId !== 'custom' : Boolean(models.length),
  }
}

export function createProfile(name = '默认配置'): AIProfile {
  return {
    id: `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    chat: createCapabilityConfig('zhipu', 'chat'),
    asr: createCapabilityConfig('local', 'asr'),
    tts: createCapabilityConfig('local', 'tts'),
    ttsVoice: 'alloy',
    ttsRate: 1,
  }
}

const INITIAL_PROFILE = createProfile()

export const DEFAULT_AI_CONFIG: AISettingsConfig = {
  enabled: true,
  providerId: INITIAL_PROFILE.chat.providerId,
  modelId: INITIAL_PROFILE.chat.modelId,
  activeProfileId: INITIAL_PROFILE.id,
  profiles: [INITIAL_PROFILE],
  storageMode: 'memory',
  browserVoiceName: '',
  browserRate: 1,
}

/** 兼容旧版引用：默认使用智谱免费模型 */
export const ZHIPU_MODEL = {
  id: 'zhipu' as const,
  name: '智谱 AI',
  modelLabel: 'GLM-4.7-Flash',
  modelId: 'glm-4.7-flash',
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
  keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
  free: true,
}

export const AI_MAX_INPUT_CHARS = 30000

export function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return ''
  if (trimmed.length <= 8) return '••••••••'
  return `••••••••${trimmed.slice(-4)}`
}

/** 规范化用户填写的 Base URL，去掉末尾斜杠 */
export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}
