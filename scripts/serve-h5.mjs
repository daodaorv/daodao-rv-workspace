import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const project = process.argv[2]
const projects = {
  miniprogram: { directory: path.join(root, 'miniprogram', 'dist', 'h5'), port: 5174 },
  'mobile-admin': { directory: path.join(root, 'mobile-admin', 'dist', 'h5'), port: 5173 }
}
const target = projects[project]
if (!target) throw new Error('用法：node scripts/serve-h5.mjs miniprogram|mobile-admin')
if (!fs.existsSync(path.join(target.directory, 'index.html'))) {
  throw new Error(`未找到 H5 构建产物：${target.directory}，请先运行 npm run build:h5 --prefix ${project}`)
}

const mime = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

const server = http.createServer((request, response) => {
  const requestPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
  const candidate = path.resolve(target.directory, `.${requestPath}`)
  const safePath = candidate.startsWith(path.resolve(target.directory)) ? candidate : ''
  const filePath = safePath && fs.existsSync(safePath) && fs.statSync(safePath).isFile() ? safePath : path.join(target.directory, 'index.html')
  response.setHeader('Content-Type', mime[path.extname(filePath)] || 'application/octet-stream')
  fs.createReadStream(filePath).on('error', () => { response.statusCode = 500; response.end('H5 resource error') }).pipe(response)
})

server.listen(target.port, '0.0.0.0', () => {
  console.log(`${project} H5 ready: http://localhost:${target.port}/`)
})
