import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  createBackendBaseImagePrepareFailureMessage,
  loadWorkspaceDockerEnv,
  resolveBackendDockerSettings
} from './docker-backend.lib.mjs'

const workspaceRoot = process.cwd()
const dockerEnv = loadWorkspaceDockerEnv({ workspaceRoot, processEnv: process.env })

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: workspaceRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: dockerEnv,
    ...options
  })
}

function imageExists(image) {
  try {
    run('docker', ['image', 'inspect', image])
    return true
  } catch {
    return false
  }
}

function loadFromTar(tarPath) {
  run('docker', ['load', '-i', tarPath], {
    stdio: 'inherit'
  })
}

function pullImage(image) {
  run('docker', ['pull', image], {
    stdio: 'inherit'
  })
}

function tagImage(sourceImage, targetImage) {
  if (sourceImage === targetImage) {
    return
  }

  run('docker', ['tag', sourceImage, targetImage], {
    stdio: 'inherit'
  })
}

const { backendBaseImage, backendBaseImageSource, backendBaseImageTar } =
  resolveBackendDockerSettings(dockerEnv)

if (imageExists(backendBaseImage)) {
  console.log(
    JSON.stringify(
      {
        status: 'ready',
        source: 'local-cache',
        backendBaseImage,
        backendBaseImageSource
      },
      null,
      2
    )
  )
  process.exit(0)
}

try {
  if (backendBaseImageTar) {
    const resolvedTarPath = path.resolve(workspaceRoot, backendBaseImageTar)
    if (!fs.existsSync(resolvedTarPath)) {
      throw new Error(`BACKEND_BASE_IMAGE_TAR not found: ${resolvedTarPath}`)
    }

    loadFromTar(resolvedTarPath)

    if (!imageExists(backendBaseImage) && imageExists(backendBaseImageSource)) {
      tagImage(backendBaseImageSource, backendBaseImage)
    }

    if (!imageExists(backendBaseImage)) {
      throw new Error(
        [
          `docker load completed but the local backend base image alias is still missing: ${backendBaseImage}`,
          `Expected either ${backendBaseImage} itself or ${backendBaseImageSource} to exist after loading the tar.`
        ].join('\n')
      )
    }

    console.log(
      JSON.stringify(
        {
          status: 'ready',
          source: 'tar',
          backendBaseImage,
          backendBaseImageSource,
          backendBaseImageTar: resolvedTarPath
        },
        null,
        2
      )
    )
    process.exit(0)
  }

  if (!imageExists(backendBaseImageSource)) {
    pullImage(backendBaseImageSource)
  }

  if (!imageExists(backendBaseImageSource)) {
    throw new Error(`source image is still missing after pull: ${backendBaseImageSource}`)
  }

  tagImage(backendBaseImageSource, backendBaseImage)

  if (!imageExists(backendBaseImage)) {
    throw new Error(`failed to tag ${backendBaseImageSource} as ${backendBaseImage}`)
  }

  console.log(
    JSON.stringify(
      {
        status: 'ready',
        source: 'registry',
        backendBaseImage,
        backendBaseImageSource
      },
      null,
      2
    )
  )
} catch (error) {
  throw new Error(
    createBackendBaseImagePrepareFailureMessage({
      backendBaseImage,
      backendBaseImageSource,
      backendBaseImageTar,
      cause: error
    })
  )
}
