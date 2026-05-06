export function createNpmInvocation({
  platform = process.platform,
  nodeExecPath = process.execPath,
  npmExecPath = process.env.npm_execpath ?? '',
  args = []
} = {}) {
  if (platform === 'win32' && npmExecPath) {
    return {
      command: nodeExecPath,
      args: [npmExecPath, ...args],
      shell: false
    }
  }

  return {
    command: 'npm',
    args,
    shell: false
  }
}

export function createNodeInvocation({
  nodeExecPath = process.execPath,
  args = []
} = {}) {
  return {
    command: nodeExecPath,
    args,
    shell: false
  }
}
