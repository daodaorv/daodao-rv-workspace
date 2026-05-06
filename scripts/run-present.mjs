import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const [, , scriptName, ...projectDirs] = process.argv

if (!scriptName || projectDirs.length === 0) {
  console.error('Usage: node scripts/run-present.mjs <script> <projectDir...>')
  process.exit(1)
}

let hasFailure = false

for (const projectDir of projectDirs) {
  const packageJsonPath = path.join(process.cwd(), projectDir, 'package.json')
  if (!fs.existsSync(packageJsonPath)) {
    console.log(`[SKIP] ${projectDir}: package.json missing`)
    hasFailure = true
    continue
  }

  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
  if (!packageJson.scripts || !packageJson.scripts[scriptName]) {
    console.log(`[SKIP] ${projectDir}: script "${scriptName}" missing`)
    hasFailure = true
    continue
  }

  console.log(`[RUN ] ${projectDir}: npm run ${scriptName}`)
  const result = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `npm run ${scriptName} --prefix ${projectDir}`], {
        stdio: 'inherit'
      })
    : spawnSync('npm', ['run', scriptName, '--prefix', projectDir], { stdio: 'inherit' })

  if (result.error || result.status !== 0) {
    hasFailure = true
  }
}

if (hasFailure) {
  process.exitCode = 1
}
