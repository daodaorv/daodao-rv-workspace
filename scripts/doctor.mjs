import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { loadWorkspaceDockerEnv, resolveBackendDockerSettings } from './docker-backend.lib.mjs'

const workspaceRoot = process.cwd()

const checks = []

function addCheck(level, label, detail) {
  checks.push({ level, label, detail })
}

function exists(relativePath) {
  return fs.existsSync(path.join(workspaceRoot, relativePath))
}

function commandExists(command) {
  const probe = process.platform === 'win32' ? 'where' : 'which'
  try {
    execFileSync(probe, [command], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function commandSucceeds(command, args) {
  try {
    execFileSync(command, args, { stdio: 'ignore' })
    return true
  } catch (error) {
    return error
  }
}

function checkFile(relativePath, label, level = 'critical') {
  if (exists(relativePath)) {
    addCheck('ok', label, relativePath)
  } else {
    addCheck(level, label, `missing ${relativePath}`)
  }
}

function checkCommonWindowsPath(paths, label, level = 'critical') {
  const hit = paths.find((target) => fs.existsSync(target))
  if (hit) {
    addCheck('ok', label, hit)
  } else {
    addCheck(level, label, `not found in common paths: ${paths.join(', ')}`)
  }
}

function checkCommand(command, label, level = 'critical') {
  if (commandExists(command)) {
    addCheck('ok', label, command)
  } else {
    addCheck(level, label, `${command} not found`)
  }
}

checkFile('backend/package.json', 'backend package')
checkFile('backend/prisma/schema.prisma', 'backend prisma schema')
checkFile('miniprogram/package.json', 'miniprogram package')
checkFile('miniprogram/pages.json', 'miniprogram pages')
checkFile('miniprogram/manifest.json', 'miniprogram manifest')
checkFile('admin-console/package.json', 'admin-console runnable project')
checkFile('mobile-admin/package.json', 'mobile-admin runnable project')
checkFile('.omx/plans/prd-2026-04-14-cross-platform-mvp-baseline.md', 'phase plan artifact', 'warn')
checkFile('.omx/plans/test-spec-2026-04-14-cross-platform-mvp-baseline.md', 'phase test-spec artifact', 'warn')

checkCommand('node', 'node runtime')
checkCommand('npm', 'npm runtime')
checkCommand('docker', 'docker cli', 'warn')
checkCommand('git', 'git cli', 'warn')
checkCommand('omx', 'omx cli', 'warn')
checkCommand('rg', 'ripgrep', 'warn')

if (commandExists('docker')) {
  const dockerEnv = loadWorkspaceDockerEnv({ workspaceRoot, processEnv: process.env })
  const { backendBaseImage, backendBaseImageTar } = resolveBackendDockerSettings(dockerEnv)
  const dockerComposeStatus = commandSucceeds('docker', ['compose', 'ps'])
  if (dockerComposeStatus === true) {
    addCheck('ok', 'docker daemon', 'docker compose ps')
  } else {
    addCheck('warn', 'docker daemon', 'docker compose ps failed in current execution context; verify via interactive shell')
  }

  if (commandSucceeds('docker', ['image', 'inspect', backendBaseImage]) === true) {
    addCheck('ok', 'backend base image', backendBaseImage)
  } else if (backendBaseImageTar) {
    const resolvedTar = path.resolve(workspaceRoot, backendBaseImageTar)
    if (fs.existsSync(resolvedTar)) {
      addCheck('warn', 'backend base image', `image not cached yet; can preload from ${resolvedTar}`)
    } else {
      addCheck('warn', 'backend base image', `image not cached and BACKEND_BASE_IMAGE_TAR missing: ${resolvedTar}`)
    }
  } else {
    addCheck('warn', 'backend base image', `${backendBaseImage} not cached locally; run npm run docker:prepare or point BACKEND_BASE_IMAGE to a reachable mirror`)
  }
}

if (commandExists('git')) {
  if (commandSucceeds('git', ['rev-parse', '--show-toplevel']) === true) {
    addCheck('ok', 'workspace git root', workspaceRoot)
  } else {
    addCheck('warn', 'workspace git root', 'workspace root is not a git repository')
  }
}

if (process.platform === 'win32') {
  checkCommonWindowsPath(
    [
      'C:\\Program Files\\HBuilderX\\HBuilderX.exe',
      'C:\\Program Files (x86)\\HBuilderX\\HBuilderX.exe',
      'D:\\Program Files\\HBuilderX\\HBuilderX.exe',
      'D:\\Program Files (x86)\\HBuilderX\\HBuilderX.exe'
    ],
    'HBuilderX'
  )
  checkCommonWindowsPath(
    [
      'C:\\Program Files\\Tencent\\微信web开发者工具\\cli.bat',
      'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
      'C:\\Program Files\\Tencent\\微信web开发者工具\\微信开发者工具.exe',
      'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe',
      'C:\\Program Files\\WeChat DevTools\\cli.bat',
      'C:\\Program Files (x86)\\WeChat DevTools\\cli.bat',
      'D:\\Program Files\\Tencent\\微信web开发者工具\\cli.bat',
      'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat',
      'D:\\Program Files\\Tencent\\微信web开发者工具\\微信开发者工具.exe',
      'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\微信开发者工具.exe',
      'D:\\Program Files\\WeChat DevTools\\cli.bat',
      'D:\\Program Files (x86)\\WeChat DevTools\\cli.bat'
    ],
    'WeChat DevTools'
  )

  if (commandExists('wsl')) {
    if (commandSucceeds('wsl.exe', ['-l', '-q']) === true) {
      addCheck('ok', 'wsl access', 'wsl -l -q')
    } else {
      addCheck('warn', 'wsl access', 'wsl exists but listing distros failed')
    }
  } else {
    addCheck('warn', 'wsl access', 'wsl not found')
  }
}

console.log('Workspace doctor report')
for (const check of checks) {
  console.log(`[${check.level.toUpperCase()}] ${check.label}: ${check.detail}`)
}

const hasCritical = checks.some((check) => check.level === 'critical')
if (hasCritical) {
  process.exitCode = 1
}
