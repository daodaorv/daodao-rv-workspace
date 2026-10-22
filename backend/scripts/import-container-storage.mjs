import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, copyFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const storage = resolve(dirname(fileURLToPath(import.meta.url)), '../storage')
const staging = join(storage, 'legacy-container-import')
const directories = ['uploads', 'private-contracts', 'private-vehicle-acceptance', 'private-cooperation-finance']
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
let copied = 0
let existing = 0
function merge(source, destination) {
  mkdirSync(destination, { recursive: true })
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isDirectory()) merge(from, to)
    else if (entry.isFile()) {
      if (existsSync(to)) {
        if (hash(from) !== hash(to)) throw new Error('本地与容器文件冲突，停止合并并保留双方文件')
        existing++
      } else {
        copyFileSync(from, to)
        if (hash(from) !== hash(to)) throw new Error('复制后文件哈希不符')
        copied++
      }
    } else throw new Error('归档含非普通文件，停止自动合并')
  }
}
for (const directory of directories) {
  const target = join(staging, directory)
  mkdirSync(target, { recursive: true })
  const result = spawnSync('docker', ['cp', `daodao-backend:/app/storage/${directory}/.`, target], { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error('读取旧容器存储失败，原卷保持不变')
  merge(target, join(storage, directory))
}
console.log(`原容器存储合并校验通过：新增 ${copied} 文件，已有内容相同 ${existing} 文件；原卷及暂存副本保留。`)
