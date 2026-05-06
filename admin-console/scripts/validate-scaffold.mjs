import fs from 'node:fs'
import path from 'node:path'

const cwd = process.cwd()
const mode = process.argv[2] ?? 'check'
const requiredPaths = [
  'package.json',
  'index.html',
  'tsconfig.json',
  'vite.config.ts',
  '.env.example',
  path.join('src', 'main.ts'),
  path.join('src', 'App.vue')
]

const missing = requiredPaths.filter((relativePath) => !fs.existsSync(path.join(cwd, relativePath)))

if (missing.length > 0) {
  console.error(`[admin-console] scaffold check failed during ${mode}`)
  for (const relativePath of missing) {
    console.error(`- missing ${relativePath}`)
  }
  process.exit(1)
}

console.log(`[admin-console] scaffold check passed for ${mode}`)
