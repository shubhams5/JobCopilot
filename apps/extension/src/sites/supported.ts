import type { JobSite } from '../shared/types';

/** Domains that ship with required host access in the manifest. */
export const BUILTIN_DOMAIN_KEYS = [
  'linkedin.com',
  'naukri.com',
  'indeed.com',
  'greenhouse.io',
  'lever.co',
  'myworkdayjobs.com',
  'ashbyhq.com',
] as const;

export type BuiltinDomainKey = (typeof BUILTIN_DOMAIN_KEYS)[number];

export const BUILTIN_DOMAIN_LABELS: Record<BuiltinDomainKey, string> = {
  'linkedin.com': 'LinkedIn',
  'naukri.com': 'Naukri',
  'indeed.com': 'Indeed',
  'greenhouse.io': 'Greenhouse',
  'lever.co': 'Lever',
  'myworkdayjobs.com': 'Workday',
  'ashbyhq.com': 'Ashby',
};

export function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

export function builtinDomainKeyForHost(hostname: string): BuiltinDomainKey | null {
  const host = normalizeHostname(hostname);
  for (const key of BUILTIN_DOMAIN_KEYS) {
    if (host === key || host.endsWith(`.${key}`)) {
      return key;
    }
  }
  return null;
}

export function isBuiltinSupportedHost(hostname: string): boolean {
  return builtinDomainKeyForHost(hostname) !== null;
}

/** Origin pattern used for optional host permission requests. */
export function originPatternForUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}/*`;
  } catch {
    return null;
  }
}

export function isCareerishPath(pathname: string): boolean {
  return /\/(careers|jobs|job|vacancies|openings|apply)(\/|$)/i.test(pathname) || /career/i.test(pathname);
}

export function siteNeedsOptionalPermission(site: JobSite, hostname: string): boolean {
  if (isBuiltinSupportedHost(hostname)) return false;
  return site === 'company-careers' || site === 'unknown';
}
