import type { EncryptedKeyRecord } from './types'

const PBKDF2_ITERATIONS = 210_000
const SALT_BYTES = 16
const IV_BYTES = 12

export class CryptoUnavailableError extends Error {
  constructor() {
    super('当前浏览器不支持安全加密，请使用仅本次使用方式。')
    this.name = 'CryptoUnavailableError'
  }
}

export class UnlockError extends Error {
  constructor(message = '解锁密码不正确，或保存的数据已损坏。') {
    super(message)
    this.name = 'UnlockError'
  }
}

function getCrypto(): Crypto {
  if (typeof window === 'undefined' || !window.crypto?.subtle || !window.crypto.getRandomValues) {
    throw new CryptoUnavailableError()
  }
  return window.crypto
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const cryptoApi = getCrypto()
  const passwordKey = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** 使用独立随机盐与 IV 加密 API Key，密码和派生密钥都不会被保存 */
export async function encryptApiKey(
  apiKey: string,
  password: string,
): Promise<Omit<EncryptedKeyRecord, 'id' | 'providerId' | 'modelId' | 'createdAt'>> {
  const cryptoApi = getCrypto()
  const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES))
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS)
  const ciphertext = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(apiKey),
  )
  return {
    ciphertext,
    salt,
    iv,
    iterations: PBKDF2_ITERATIONS,
  }
}

export async function decryptApiKey(record: EncryptedKeyRecord, password: string): Promise<string> {
  const cryptoApi = getCrypto()
  try {
    const key = await deriveKey(password, record.salt, record.iterations)
    const plaintext = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv as BufferSource },
      key,
      record.ciphertext,
    )
    return new TextDecoder().decode(plaintext)
  } catch {
    throw new UnlockError()
  }
}

export function isCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle)
}
