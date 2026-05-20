const PLACEHOLDER_REMOTE_HOSTS = [
  'example.com'
]

function trimImageUrl(url?: string | null) {
  return typeof url === 'string' ? url.trim() : ''
}

export function isPlaceholderRemoteImageUrl(url?: string | null) {
  const value = trimImageUrl(url)
  if (!value) {
    return false
  }

  try {
    const parsed = new URL(value)
    return PLACEHOLDER_REMOTE_HOSTS.includes(parsed.hostname.toLowerCase())
  } catch {
    return PLACEHOLDER_REMOTE_HOSTS.some((host) => value.startsWith(`https://${host}/`) || value.startsWith(`http://${host}/`))
  }
}

export function resolveImageUrl(url: string | null | undefined, fallback: string) {
  const value = trimImageUrl(url)
  if (!value || isPlaceholderRemoteImageUrl(value)) {
    return fallback
  }
  return value
}

export function resolveAvatarUrl(url?: string | null) {
  return resolveImageUrl(url, '/static/default-avatar.png')
}

export function resolveVehicleImageUrl(url?: string | null) {
  return resolveImageUrl(url, '/static/default-vehicle.png')
}
