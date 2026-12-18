import { handleCommandRequest } from '../../server/aiCore.js'

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: {
      sizeLimit: '32kb',
    },
  },
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  let body = req.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      res.status(400).json({ error: '请求体不是有效 JSON。', code: 'BAD_JSON' })
      return
    }
  }
  if (!body || typeof body !== 'object') body = {}

  const clientKey =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  const authHeader = String(req.headers.authorization || '').trim()
  const apiKey = /^Bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^Bearer\s+/i, '').trim()
    : ''

  const result = await handleCommandRequest({
    body,
    env: process.env,
    clientKey,
    apiKey,
  })

  res.setHeader('Cache-Control', 'no-store')
  res.status(result.status).json(result.body)
}
