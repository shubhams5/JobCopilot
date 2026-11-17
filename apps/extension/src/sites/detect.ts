import type { JobPageMeta, JobSite } from '../shared/types';

function textOf(selector: string): string {
  const el = document.querySelector(selector);
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function metaContent(name: string): string {
  const el =
    document.querySelector(`meta[property="${name}"]`) ||
    document.querySelector(`meta[name="${name}"]`);
  return (el?.getAttribute('content') ?? '').trim();
}

function detectSite(url: URL): JobSite {
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  if (host.includes('linkedin.com') && path.includes('/jobs')) {
    return 'linkedin';
  }
  if (host.includes('naukri.com')) {
    return 'naukri';
  }
  if (host.includes('indeed.')) {
    return 'indeed';
  }
  if (host.includes('greenhouse.io') || host.includes('boards.greenhouse.io')) {
    return 'greenhouse';
  }
  if (host.includes('lever.co')) {
    return 'lever';
  }
  if (host.includes('myworkdayjobs.com') || host.includes('workday.com')) {
    return 'workday';
  }
  if (host.includes('ashbyhq.com')) {
    return 'ashby';
  }
  if (
    /\/(careers|jobs|job|vacancies|openings)(\/|$)/i.test(path) ||
    /career/i.test(path)
  ) {
    return 'company-careers';
  }
  return 'unknown';
}

function sourceLabel(
  site: JobSite,
): JobPageMeta['sourceLabel'] {
  if (site === 'linkedin') return 'LinkedIn';
  if (site === 'naukri') return 'Naukri';
  return 'Company Portal';
}

function extractLinkedIn(): Partial<JobPageMeta> {
  return {
    title:
      textOf('.job-details-jobs-unified-top-card__job-title') ||
      textOf('h1') ||
      document.title,
    company:
      textOf('.job-details-jobs-unified-top-card__company-name') ||
      textOf('a.topcard__org-name-link') ||
      '',
    location:
      textOf('.job-details-jobs-unified-top-card__bullet') ||
      textOf('.topcard__flavor--bullet') ||
      '',
    description:
      textOf('#job-details') ||
      textOf('.jobs-description__content') ||
      textOf('.jobs-box__html-content') ||
      '',
  };
}

function extractNaukri(): Partial<JobPageMeta> {
  const title =
    textOf('.jd-header-title') ||
    textOf('h1.jd-header-title') ||
    textOf('[class*="job-title"]') ||
    textOf('[class*="JobTitle"]') ||
    textOf('h1') ||
    // Listing page with apply drawer open — title often in left column header
    textOf('.styles_jd-header-title__') ||
    textOf('header h1') ||
    document.title.replace(/\s*[|\-–].*naukri.*/i, '').trim();

  return {
    title,
    company:
      textOf('.jd-header-comp-name a') ||
      textOf('.jd-header-comp-name') ||
      textOf('a.comp-name') ||
      textOf('[class*="company-name" i]') ||
      textOf('[class*="comp-name" i]') ||
      '',
    location:
      textOf('.locWdth') ||
      textOf('.loc') ||
      textOf('[class*="location" i]') ||
      '',
    description:
      textOf('.job-desc') ||
      textOf('.dang-inner-html') ||
      textOf('#jobDescription') ||
      textOf('[class*="job-description" i]') ||
      '',
  };
}

function extractIndeed(): Partial<JobPageMeta> {
  return {
    title: textOf('h1') || textOf('[data-testid="jobsearch-JobInfoHeader-title"]') || document.title,
    company:
      textOf('[data-company-name="true"]') ||
      textOf('[data-testid="inlineHeader-companyName"]') ||
      '',
    location: textOf('[data-testid="job-location"]') || '',
    description: textOf('#jobDescriptionText') || textOf('.jobsearch-jobDescriptionText') || '',
  };
}

function extractGreenhouse(): Partial<JobPageMeta> {
  return {
    title: textOf('h1') || document.title,
    company: textOf('.company-name') || metaContent('og:site_name') || '',
    location: textOf('.location') || '',
    description: textOf('#content') || textOf('.content') || textOf('div[class*="description"]') || '',
  };
}

function extractLever(): Partial<JobPageMeta> {
  return {
    title: textOf('h2') || textOf('.posting-headline h2') || document.title,
    company: textOf('.main-header-logo') || metaContent('og:site_name') || '',
    location: textOf('.posting-categories .location') || textOf('.sort-by-time') || '',
    description: textOf('.content') || textOf('[data-qa="job-description"]') || '',
  };
}

function extractWorkday(): Partial<JobPageMeta> {
  return {
    title:
      textOf('[data-automation-id="jobPostingHeader"]') ||
      textOf('h1') ||
      document.title,
    company:
      textOf('[data-automation-id="company"]') ||
      metaContent('og:site_name') ||
      location.hostname.replace(/^www\./, ''),
    location: textOf('[data-automation-id="locations"]') || '',
    description:
      textOf('[data-automation-id="jobPostingDescription"]') ||
      textOf('[data-automation-id="job-posting-description"]') ||
      textOf('main') ||
      '',
  };
}

function extractGeneric(): Partial<JobPageMeta> {
  const title =
    textOf('h1') ||
    metaContent('og:title') ||
    document.title.replace(/\s*[|\-–].*$/, '').trim();
  return {
    title,
    company: metaContent('og:site_name') || location.hostname.replace(/^www\./, ''),
    location: '',
    description:
      textOf('[class*="description"]') ||
      textOf('article') ||
      textOf('main') ||
      metaContent('og:description') ||
      '',
  };
}

export function extractJobPageMeta(): JobPageMeta | null {
  const url = new URL(window.location.href);
  const site = detectSite(url);
  if (site === 'unknown') {
    // Still show widget on career-ish pages only when we have a job-like title.
    const generic = extractGeneric();
    if (!generic.title || generic.title.length < 3) {
      return null;
    }
  }

  let partial: Partial<JobPageMeta> = {};
  switch (site) {
    case 'linkedin':
      partial = extractLinkedIn();
      break;
    case 'naukri':
      partial = extractNaukri();
      break;
    case 'indeed':
      partial = extractIndeed();
      break;
    case 'greenhouse':
      partial = extractGreenhouse();
      break;
    case 'lever':
      partial = extractLever();
      break;
    case 'workday':
      partial = extractWorkday();
      break;
    case 'ashby':
    case 'company-careers':
    default:
      partial = extractGeneric();
      break;
  }

  const rawTitle = (partial.title || document.title || '').trim();
  const title =
    !rawTitle || /^untitled/i.test(rawTitle) || rawTitle === 'Naukri.com'
      ? document.title.replace(/\s*[|\-–].*$/, '').trim() || 'Untitled role'
      : rawTitle;
  const company = (partial.company || url.hostname.replace(/^www\./, '')).trim();
  const description = (partial.description || '').trim();

  return {
    site: site === 'unknown' ? 'company-careers' : site,
    title,
    company,
    location: partial.location?.trim() || undefined,
    description: description.slice(0, 20000),
    url: url.href,
    sourceLabel: sourceLabel(site === 'unknown' ? 'company-careers' : site),
  };
}

export function shouldInjectWidget(): boolean {
  return extractJobPageMeta() !== null;
}

export function mapSiteToApplySource(
  site: JobSite,
): 'linkedin' | 'naukri' | 'greenhouse' | 'lever' | 'workday' | 'ashby' | 'custom' {
  if (site === 'linkedin') return 'linkedin';
  if (site === 'naukri') return 'naukri';
  if (site === 'greenhouse') return 'greenhouse';
  if (site === 'lever') return 'lever';
  if (site === 'workday') return 'workday';
  if (site === 'ashby') return 'ashby';
  return 'custom';
}
