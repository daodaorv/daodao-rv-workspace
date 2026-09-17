import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { patchRuntimeSocketFiles } from './patch-runtime-socket.mjs'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = path.join(projectRoot, 'unpackage', 'dist', 'dev', 'mp-weixin')
let timer

function patch() {
  for (const result of patchRuntimeSocketFiles()) {
    if (result.patched) console.log(`[mobile-admin] auto-patched ${result.filePath}`)
  }
}

function schedulePatch() {
  clearTimeout(timer)
  timer = setTimeout(patch, 250)
}

if (!fs.existsSync(outputRoot)) {
  throw new Error(`mp-weixin output missing: ${outputRoot}`)
}

patch()
fs.watch(outputRoot, { recursive: true }, schedulePatch)
console.log(`[mobile-admin] watching HBuilderX output: ${outputRoot}`)
