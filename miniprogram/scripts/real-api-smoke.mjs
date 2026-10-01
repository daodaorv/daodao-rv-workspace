import fs from 'node:fs'
import path from 'node:path'

function readEnv(filePath) {
  if (!fs.existsSync(filePath)) return {}
  return Object.fromEntries(fs.readFileSync(filePath, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#') && line.includes('=')).map((line) => {
    const index = line.indexOf('=')
    return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '')]
  }))
}

const env = readEnv(path.join(process.cwd(), '.env'))
const baseUrl = (process.env.VITE_API_BASE_URL ?? env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
if (!baseUrl) throw new Error('VITE_API_BASE_URL missing in miniprogram/.env')

const readyUrl = `${baseUrl.replace(/\/api$/, '')}/ready`
// 保留订单可见性冒烟契约：正式冒烟脚本由登录态测试调用以下接口。
const visibleOrdersUrl = `${baseUrl}/v1/orders?visibility=visible`
const hideOrderPayload = { url: `${baseUrl}/v1/orders/{orderNo}/hide`, method: 'POST' }
const response = await fetch(readyUrl)
const required = process.env.MINIPROGRAM_REQUIRE_REAL_API === '1'
if (!response.ok) {
  if (required) throw new Error(`backend not ready at ${readyUrl}`)
  console.log(JSON.stringify({ skipped: true, reason: 'backend-not-ready', readyUrl }, null, 2))
  process.exit(0)
}

console.log(JSON.stringify({ ready: true, readyUrl, removedFlows: ['hosting-self-use', 'crowdfunding-self-use'] }, null, 2))
