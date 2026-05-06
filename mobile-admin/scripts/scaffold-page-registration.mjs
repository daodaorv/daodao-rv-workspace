import fs from 'node:fs'
import path from 'node:path'

function toPosixPath(relativePath) {
  return relativePath.replaceAll(path.sep, '/').replaceAll('\\', '/')
}

export function normalizeVuePageRoute(relativePath) {
  const normalizedPath = toPosixPath(relativePath)

  if (!normalizedPath.startsWith('pages/') || !normalizedPath.endsWith('.vue')) {
    return ''
  }

  return normalizedPath.slice(0, -'.vue'.length)
}

export function findUnregisteredVuePages({
  vueFiles,
  registeredPagePaths
}) {
  const registeredPages = new Set(registeredPagePaths)

  return vueFiles
    .map((relativePath) => normalizeVuePageRoute(relativePath))
    .filter((pagePath) => pagePath && !registeredPages.has(pagePath))
}

export function findForbiddenPageCredentialExposures({ pageSources }) {
  const exposures = []

  for (const item of pageSources) {
    if (/Passw0rd!/i.test(item.source)) {
      exposures.push({
        relativePath: item.relativePath,
        reason: 'hardcoded seed password'
      })
    }

    if (/联调账号\s*[:：][^<\n\r]*\/[^<\n\r]*/.test(item.source)) {
      exposures.push({
        relativePath: item.relativePath,
        reason: 'inline credential hint'
      })
    }
  }

  return exposures
}

export function listVueFiles(rootDir) {
  const files = []

  function visit(currentDir) {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const absolutePath = path.join(currentDir, entry.name)

      if (entry.isDirectory()) {
        visit(absolutePath)
      } else if (entry.isFile() && entry.name.endsWith('.vue')) {
        files.push(toPosixPath(path.relative(rootDir, absolutePath)))
      }
    }
  }

  visit(rootDir)
  return files.sort()
}
