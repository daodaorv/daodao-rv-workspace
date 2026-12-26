import { BlockList, isIP, SocketAddress } from 'node:net'

export function normalizeIp(address: string): string {
  if (isIP(address) !== 6 || address.includes('%')) return address
  const canonical = new SocketAddress({ address, family: 'ipv6' }).address
  return canonical.replace(/^::ffff:(?=\d+\.)/, '')
}

export function buildProxyTrust(value = '') {
  const ipv4 = new BlockList()
  const ipv6 = new BlockList()
  ipv4.addAddress('127.0.0.1')
  ipv6.addAddress('::1', 'ipv6')
  for (const entry of value === '' ? [] : value.split(',')) {
    const [raw, prefix, ...extra] = entry.trim().split('/')
    const version = isIP(raw)
    const invalid = new Error('TRUST_PROXY_CIDRS 必须为逗号分隔的 IP 或非零前缀 CIDR')
    if (!version || raw.includes('%') || extra.length || (prefix !== undefined && !/^[1-9]\d{0,2}$/.test(prefix))) throw invalid
    const address = normalizeIp(raw)
    const v4 = isIP(address) === 4
    const max = v4 ? 32 : 128
    // 映射地址的前 96 位是 IPv6 标识，不能让 /96 变成 IPv4 的 /0。
    const bits = prefix === undefined ? max : Number(prefix) - (version === 6 && v4 ? 96 : 0)
    if (bits < 1 || bits > max) throw invalid
    if (v4) ipv4.addSubnet(address, bits)
    else ipv6.addSubnet(address, bits, 'ipv6')
  }
  return (peer: string, hop: number) => {
    if (hop !== 0 || peer.includes('%')) return false
    const address = normalizeIp(peer)
    return isIP(address) === 4 ? ipv4.check(address) : isIP(address) === 6 && ipv6.check(address, 'ipv6')
  }
}
