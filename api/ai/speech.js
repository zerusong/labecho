import { handleSpeechRequest } from '../../server/aiCore.js'

export const config = {
  maxDuration: 60,
  api: { bodyParser: { sizeLimit: '64kb' } },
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

  const authHeader = String(req.headers.authorization || '').trim()
  const apiKey = /^Bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^Bearer\s+/i, '').trim()
    : ''

  const result = await handleSpeechRequest({ body, env: process.env, apiKey })
  res.setHeader('Cache-Control', 'no-store')

  if (result.audio) {
    res.setHeader('Content-Type', result.contentType || 'audio/mpeg')
    res.status(result.status).send(result.audio)
    return
  }
  res.status(result.status).json(result.body)
}
