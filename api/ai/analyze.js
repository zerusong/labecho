import { handleAnalyzeRequest } from '../../server/aiCore.js'

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: '1mb',
    },
  },
}

function parseBody(body) {
  if (!body) return {}
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch {
      return null
    }
  }
  return body
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  const body = parseBody(req.body)
  if (body === null) {
    res.status(400).json({ error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
    return
  }

  const clientKey =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'

  const authHeader = String(req.headers.authorization || '').trim()
  const apiKey = /^Bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^Bearer\s+/i, '').trim()
    : ''

  const result = await handleAnalyzeRequest({
    body,
    env: process.env,
    clientKey,
    apiKey,
  })

  res.setHeader('Cache-Control', 'no-store')
  res.status(result.status).json(result.body)
}
