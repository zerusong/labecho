import {
  getAIConfig,
  getPublicStatus,
  handleAnalyzeRequest,
  handleCommandRequest,
  handleModelsRequest,
  handleSpeechRequest,
  handleTestRequest,
  handleTranscribeRequest,
} from './aiCore.js'

const BODY_LIMIT_BYTES = 1_000_000
const AUDIO_BODY_LIMIT_BYTES = 6_000_000

function readUserKey(req) {
  const header = String(req.headers.authorization || '').trim()
  if (!/^Bearer\s+/i.test(header)) return ''
  return header.replace(/^Bearer\s+/i, '').trim()
}

function readBody(req, limit = BODY_LIMIT_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('PAYLOAD_TOO_LARGE'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(payload)
}

/** 音频接口直接返回二进制，其余返回 JSON */
function sendResult(res, result) {
  if (result.audio) {
    res.statusCode = result.status
    res.setHeader('Content-Type', result.contentType || 'audio/mpeg')
    res.setHeader('Cache-Control', 'no-store')
    res.end(result.audio)
    return
  }
  sendJson(res, result.status, result.body)
}

/**
 * Vite 开发 / 预览服务器中的 AI 接口中间件。
 * 与 Vercel Serverless Function 共用 server/aiCore.js。
 */
export function aiDevApiPlugin(env) {
  const runtimeEnv = { ...process.env, ...env }

  const middleware = async (req, res, next) => {
    const pathname = (req.url || '').split('?')[0]
    if (!pathname.startsWith('/api/ai/')) {
      next()
      return
    }

    try {
      if (pathname === '/api/ai/status') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        sendJson(res, 200, getPublicStatus(getAIConfig(runtimeEnv)))
        return
      }

      if (pathname === '/api/ai/analyze') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        const raw = await readBody(req)
        let body
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          sendJson(res, 400, { error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
          return
        }
        const clientKey =
          String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
          req.socket?.remoteAddress ||
          'local'
        const result = await handleAnalyzeRequest({
          body,
          env: runtimeEnv,
          clientKey,
          apiKey: readUserKey(req),
        })
        sendJson(res, result.status, result.body)
        return
      }

      if (pathname === '/api/ai/command') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        const raw = await readBody(req)
        let body
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          sendJson(res, 400, { error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
          return
        }
        const clientKey =
          String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
          req.socket?.remoteAddress ||
          'local'
        const result = await handleCommandRequest({
          body,
          env: runtimeEnv,
          clientKey,
          apiKey: readUserKey(req),
        })
        sendJson(res, result.status, result.body)
        return
      }

      if (pathname === '/api/ai/test' || pathname === '/api/ai/models') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        const raw = await readBody(req)
        let body
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          sendJson(res, 400, { error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
          return
        }
        const clientKey =
          String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
          req.socket?.remoteAddress ||
          'local'
        const result =
          pathname === '/api/ai/models'
            ? await handleModelsRequest({ body, env: runtimeEnv, apiKey: readUserKey(req) })
            : await handleTestRequest({
                body,
                env: runtimeEnv,
                clientKey,
                apiKey: readUserKey(req),
              })
        sendResult(res, result)
        return
      }

      if (pathname === '/api/ai/speech') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        const raw = await readBody(req)
        let body
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          sendJson(res, 400, { error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
          return
        }
        const result = await handleSpeechRequest({
          body,
          env: runtimeEnv,
          apiKey: readUserKey(req),
        })
        sendResult(res, result)
        return
      }

      if (pathname === '/api/ai/transcribe') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' })
          return
        }
        const raw = await readBody(req, AUDIO_BODY_LIMIT_BYTES)
        let body
        try {
          body = raw ? JSON.parse(raw) : {}
        } catch {
          sendJson(res, 400, { error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
          return
        }
        const clientKey =
          String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
          req.socket?.remoteAddress ||
          'local'
        const result = await handleTranscribeRequest({
          body,
          env: runtimeEnv,
          clientKey,
          apiKey: readUserKey(req),
        })
        sendResult(res, result)
        return
      }

      sendJson(res, 404, { error: 'Not Found' })
    } catch (error) {
      if (error?.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: '请求体过大，请缩小文本范围。', code: 'TEXT_TOO_LONG' })
        return
      }
      console.error('[LabEcho AI] dev api error', error?.name || 'unknown')
      sendJson(res, 500, { error: '服务端处理失败，请稍后重试。', code: 'INTERNAL_ERROR' })
    }
  }

  return {
    name: 'labecho-ai-dev-api',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
