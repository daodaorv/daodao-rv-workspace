export function parseSimpleEnvSource(source) {
  const env = {}

  for (const rawLine of String(source ?? '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const separatorIndex = line.indexOf('=')
    if (separatorIndex <= 0) continue

    const key = line.slice(0, separatorIndex).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue

    const rawValue = line.slice(separatorIndex + 1).trim()
    env[key] = unquoteSimpleEnvValue(rawValue)
  }

  return env
}

function unquoteSimpleEnvValue(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replaceAll('\\"', '"')
  }

  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1)
  }

  const commentIndex = value.indexOf(' #')
  return (commentIndex >= 0 ? value.slice(0, commentIndex) : value).trim()
}
