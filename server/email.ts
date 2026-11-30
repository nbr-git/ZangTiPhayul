import { resolveMx, resolve4, resolve6 } from 'node:dns/promises';

const cache = new Map<string, { ok: boolean; at: number }>();

/**
 * Checks that the email's domain can receive mail (MX record, or an A/AAAA fallback per RFC 5321).
 * Lookup failures other than "domain does not exist / has no records" are allowed through so a DNS
 * outage does not block sign-up. EMAIL_DNS_CHECK=off disables the lookup.
 */
export async function emailDomainProblem(email: string): Promise<string | null> {
  if (process.env.EMAIL_DNS_CHECK === 'off') return null;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const hit = cache.get(domain);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.ok ? null : `No mail server exists for ${domain}. Check the address for typos.`;
  const missing = (e: unknown) => ['ENOTFOUND', 'ENODATA', 'ENODOMAIN', 'NXDOMAIN'].includes((e as { code?: string }).code ?? '');
  const timeout = new Promise<'timeout'>(r => setTimeout(() => r('timeout'), 4000));
  const lookup = (async () => {
    try { const mx = await resolveMx(domain); if (mx.some(m => m.exchange && m.exchange !== '.')) return true; return false; }
    catch (e) { if (!missing(e)) throw e; }
    for (const f of [resolve4, resolve6]) { try { if ((await f(domain)).length) return true; } catch (e) { if (!missing(e)) throw e; } }
    return false;
  })();
  try {
    const ok = await Promise.race([lookup, timeout]);
    if (ok === 'timeout') return null;
    cache.set(domain, { ok, at: Date.now() });
    return ok ? null : `No mail server exists for ${domain}. Check the address for typos.`;
  } catch { return null; }
}
