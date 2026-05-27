import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const workspaceRoot = path.resolve(scriptDir, '..')
const repoName = process.env.GITNEXUS_REPO || 'daodaorv'
const defaultGitNexusRoot = process.platform === 'win32'
  ? 'E:\\github-xm\\gitnexus'
  : path.resolve(workspaceRoot, '..', 'github-xm', 'gitnexus')
const cliPath = process.env.GITNEXUS_CLI ||
  path.join(process.env.GITNEXUS_HOME || defaultGitNexusRoot, 'gitnexus', 'dist', 'cli', 'index.js')

const repoAwareCommands = new Set([
  'query',
  'context',
  'impact',
  'cypher',
  'detect-changes',
  'rename',
  'route-map',
  'shape-check',
  'tool-map',
  'api-impact'
])

const [, , command, ...restArgs] = process.argv

function printUsage() {
  console.log(`Usage:
  npm run gitnexus:status
  npm run gitnexus:analyze
  npm run gitnexus:changes
  npm run gitnexus -- query "<keywords>" --limit 5
  npm run gitnexus -- context <symbol-or-uid>
  npm run gitnexus -- impact <symbol-or-uid> --direction upstream --include-tests --depth 4

Environment:
  GITNEXUS_HOME  Defaults to ${defaultGitNexusRoot}
  GITNEXUS_CLI   Defaults to ${cliPath}
  GITNEXUS_REPO  Defaults to ${repoName}`)
}

function hasOption(args, names) {
  return args.some((arg) => names.some((name) => arg === name || arg.startsWith(`${name}=`)))
}

function runGitNexus(args) {
  if (!fs.existsSync(cliPath)) {
    console.error(`GitNexus CLI not found: ${cliPath}`)
    console.error('Set GITNEXUS_CLI or GITNEXUS_HOME to the local GitNexus checkout.')
    process.exit(1)
  }

  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd: workspaceRoot,
    stdio: 'inherit',
    env: process.env
  })

  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }

  process.exit(result.status ?? 0)
}

if (!command || command === '-h' || command === '--help') {
  printUsage()
  process.exit(0)
}

if (command === 'analyze' || command === 'reindex') {
  const args = ['analyze']
  if (!hasOption(restArgs, ['--index-only', '--skills', '--skip-skills'])) {
    args.push('--index-only')
  }
  if (!hasOption(restArgs, ['--workers'])) {
    args.push('--workers', '0')
  }
  if (!hasOption(restArgs, ['--worker-timeout'])) {
    args.push('--worker-timeout', '180')
  }
  if (!hasOption(restArgs, ['--name'])) {
    args.push('--name', repoName)
  }
  runGitNexus([...args, ...restArgs, workspaceRoot])
}

const args = [command, ...restArgs]

if (repoAwareCommands.has(command) && !hasOption(args, ['--repo'])) {
  args.push('--repo', repoName)
}

if (command === 'detect-changes' && !hasOption(args, ['--scope'])) {
  args.push('--scope', 'all')
}

runGitNexus(args)
