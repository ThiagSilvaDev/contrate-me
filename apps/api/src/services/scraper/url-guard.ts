import net from 'node:net';

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.replace('::ffff:', '');
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    }
    return false;
  }

  return true;
}

export async function validatePublicUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn
): Promise<
  | { ok: true; url: URL }
  | { ok: false; code: 'INVALID_URL' | 'BLOCKED_PRIVATE_HOST'; reason: string }
> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, code: 'INVALID_URL', reason: 'A URL informada não é válida.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'INVALID_URL',
      reason: 'Apenas URLs http:// ou https:// são suportadas.'
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return {
      ok: false,
      code: 'BLOCKED_PRIVATE_HOST',
      reason: 'Hosts locais ou internos não são permitidos na extração de vagas.'
    };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        code: 'BLOCKED_PRIVATE_HOST',
        reason: 'Endereços IP privados não são permitidos na extração de vagas.'
      };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dnsLookup(host);
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          code: 'BLOCKED_PRIVATE_HOST',
          reason: 'O domínio informado resolve para um endereço IP privado.'
        };
      }
    }
  } catch {
    // Allow fetch to return network error cleanly if DNS fails in restricted environments
  }

  return { ok: true, url: parsed };
}
