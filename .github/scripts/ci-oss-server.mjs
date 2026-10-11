import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const port = Number(process.env.CI_OSS_PORT || 9000)
const bucket = process.env.CI_OSS_BUCKET || 'daodao-ci-media'
const objects = new Map()

function decodePath(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function objectKey(requestUrl) {
  const parsed = new URL(requestUrl, `http://127.0.0.1:${port}`)
  const segments = parsed.pathname.split('/').filter(Boolean).map(decodePath)
  if (segments[0] === bucket) segments.shift()
  return segments.join('/')
}

function send(response, statusCode, body = '', headers = {}) {
  response.writeHead(statusCode, { 'Content-Length': Buffer.byteLength(body), ...headers })
  response.end(body)
}

function listObjects(requestUrl) {
  const parsed = new URL(requestUrl, `http://127.0.0.1:${port}`)
  const prefix = parsed.searchParams.get('prefix') || ''
  const entries = [...objects.entries()]
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => `<Contents><Key>${key}</Key><Size>${value.content.length}</Size><ETag>${value.etag}</ETag></Contents>`)
    .join('')
  return `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${bucket}</Name>${entries}</ListBucketResult>`
}

const server = createServer((request, response) => {
  if (request.url === '/health') return send(response, 200, 'ok')
  if (request.method === 'GET' && new URL(request.url, `http://127.0.0.1:${port}`).searchParams.has('prefix')) {
    return send(response, 200, listObjects(request.url), { 'Content-Type': 'application/xml' })
  }

  const key = objectKey(request.url || '/')
  if (!key) return send(response, request.method === 'HEAD' ? 200 : 200, '')

  if (request.method === 'PUT') {
    const chunks = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      const content = Buffer.concat(chunks)
      const etag = `"${createHash('md5').update(content).digest('hex')}"`
      objects.set(key, { content, etag, mime: request.headers['content-type'] || 'application/octet-stream' })
      send(response, 200, '', { ETag: etag })
    })
    return
  }

  const object = objects.get(key)
  if (!object) return send(response, 404, 'NoSuchKey')
  if (request.method === 'HEAD') return send(response, 200, '', { 'Content-Type': object.mime, 'Content-Length': object.content.length, ETag: object.etag })
  if (request.method === 'GET') return send(response, 200, object.content, { 'Content-Type': object.mime, ETag: object.etag })
  if (request.method === 'DELETE') {
    objects.delete(key)
    return send(response, 204, '')
  }
  return send(response, 405, 'Method Not Allowed')
})

server.listen(port, '127.0.0.1')
server.on('error', error => {
  console.error(error)
  process.exitCode = 1
})

process.on('SIGTERM', () => server.close(() => process.exit(0)))
process.on('SIGINT', () => server.close(() => process.exit(0)))
