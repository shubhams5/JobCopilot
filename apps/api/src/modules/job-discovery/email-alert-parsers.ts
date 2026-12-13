import { JobLeadSource } from './job-lead.entity';
import { DiscoveredJobLead } from './job-source-adapter';

export type RawAlertEmail = {
  messageId: string;
  from: string;
  subject: string;
  html?: string;
  text?: string;
  receivedAt?: Date;
};

const TRACKING_PARAMS = new Set([
  'trk',
  'trkemail',
  'trackingid',
  'refid',
  'ebp',
  'midtoken',
  'midsig',
  'lipi',
  'lici',
  'lgtemp',
  'lgcta',
  'src',
  'xp',
  'sid',
  'vjs',
  'from',
  'advn',
  'adid',
  'sj',
  'tk',
  'bb',
  'g',
  'fromage',
  'alid',
  'cid',
]);

export function canonicalizeJobUrl(rawUrl: string): string {
  const trimmed = decodeHtmlEntities(rawUrl).trim();
  if (!trimmed) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);

    // Normalize LinkedIn comm redirect URLs to canonical /jobs/view/<id>
    if (
      parsed.hostname.includes('linkedin.com') &&
      /\/(?:comm\/)?jobs\/view\/(\d+)/i.test(parsed.pathname)
    ) {
      const idMatch = parsed.pathname.match(/\/(?:comm\/)?jobs\/view\/(\d+)/i);
      if (idMatch) {
        return `https://www.linkedin.com/jobs/view/${idMatch[1]}`;
      }
    }

    // Normalize Indeed rc/clk or viewjob URLs that carry a jk job key
    if (parsed.hostname.includes('indeed.com')) {
      const jk = parsed.searchParams.get('jk');
      if (jk) {
        return `${parsed.protocol}//${parsed.hostname}/viewjob?jk=${encodeURIComponent(jk)}`;
      }
    }

    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_value, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        keysToDelete.push(key);
      }
    });
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }

    parsed.hash = '';
    const cleaned = parsed.toString();
    return cleaned.endsWith('/') && parsed.pathname !== '/'
      ? cleaned.slice(0, -1)
      : cleaned;
  } catch {
    return trimmed;
  }
}

export function parseJobAlertEmail(email: RawAlertEmail): DiscoveredJobLead[] {
  const sender = (email.from || '').toLowerCase();
  const subject = email.subject || '';
  const html = email.html || '';
  const text = email.text || '';

  if (
    sender.includes('linkedin.com') ||
    /linkedin\.com\/(?:comm\/)?jobs\/view\/\d+/i.test(html + ' ' + text)
  ) {
    return deduplicateLeads(parseLinkedInAlert(email));
  }

  if (
    sender.includes('naukri.com') ||
    /naukri\.com\/job-listings-/i.test(html + ' ' + text)
  ) {
    return deduplicateLeads(parseNaukriAlert(email));
  }

  if (
    sender.includes('indeed.com') ||
    /indeed\.com\/(?:viewjob|rc\/clk)/i.test(html + ' ' + text)
  ) {
    return deduplicateLeads(parseIndeedAlert(email));
  }

  // Fallback for generic ATS alert emails containing Greenhouse or Lever URLs
  return deduplicateLeads(parseGenericAtsAlert(email, subject));
}

function parseLinkedInAlert(email: RawAlertEmail): DiscoveredJobLead[] {
  const leads: DiscoveredJobLead[] = [];
  const html = email.html || '';

  // Match anchor tags pointing to LinkedIn job views with nearby card text
  const anchorRegex =
    /<a\b[^>]*href=["']([^"']*linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>([\s\S]{0,600}?)(?=<a\b[^>]*linkedin\.com\/(?:comm\/)?jobs\/view\/|<\/table>|$)/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawUrl = match[1];
    const jobId = match[2];
    const title = cleanText(stripHtml(match[3]));
    const trailingText = cleanLines(stripHtml(match[4]));

    if (!title || isGenericActionLabel(title)) {
      continue;
    }

    const { company, location } = extractCompanyAndLocation(trailingText);
    const url = canonicalizeJobUrl(rawUrl);

    leads.push({
      source: 'linkedin',
      externalId: jobId,
      title,
      company: company || 'Unknown company',
      location,
      remote: inferRemote(`${title} ${location ?? ''}`),
      url,
      metadata: {
        ingestedVia: 'email_alert',
        alertSender: email.from || null,
        alertSubject: email.subject || null,
      },
    });
  }

  if (leads.length === 0 && email.text) {
    return parsePlainTextLinks(email, 'linkedin', /https?:\/\/[^\s]*linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)[^\s]*/gi);
  }

  return leads;
}

function parseNaukriAlert(email: RawAlertEmail): DiscoveredJobLead[] {
  const leads: DiscoveredJobLead[] = [];
  const html = email.html || '';

  const anchorRegex =
    /<a\b[^>]*href=["']([^"']*naukri\.com\/job-listings-[^"']*)["'][^>]*>([\s\S]*?)<\/a>([\s\S]{0,700}?)(?=<a\b[^>]*naukri\.com\/job-listings-|<\/table>|$)/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawUrl = match[1];
    const title = cleanText(stripHtml(match[2]));
    const trailingLines = cleanLines(stripHtml(match[3]));

    if (!title || isGenericActionLabel(title)) {
      continue;
    }

    const url = canonicalizeJobUrl(rawUrl);
    const idMatch = url.match(/-(\d{6,})(?:\?|$)/);
    const { company, location } = extractCompanyAndLocation(trailingLines);

    leads.push({
      source: 'naukri',
      externalId: idMatch?.[1],
      title,
      company: company || 'Unknown company',
      location,
      remote: inferRemote(`${title} ${location ?? ''}`),
      url,
      metadata: {
        ingestedVia: 'email_alert',
        alertSender: email.from || null,
        alertSubject: email.subject || null,
      },
    });
  }

  if (leads.length === 0 && email.text) {
    return parsePlainTextLinks(email, 'naukri', /https?:\/\/[^\s]*naukri\.com\/job-listings-[^\s]+/gi);
  }

  return leads;
}

function parseIndeedAlert(email: RawAlertEmail): DiscoveredJobLead[] {
  const leads: DiscoveredJobLead[] = [];
  const html = email.html || '';

  const anchorRegex =
    /<a\b[^>]*href=["']([^"']*indeed\.com\/(?:viewjob|rc\/clk)[^"']*)["'][^>]*>([\s\S]*?)<\/a>([\s\S]{0,700}?)(?=<a\b[^>]*indeed\.com\/(?:viewjob|rc\/clk)|<\/table>|$)/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawUrl = match[1];
    const title = cleanText(stripHtml(match[2]));
    const trailingLines = cleanLines(stripHtml(match[3]));

    if (!title || isGenericActionLabel(title)) {
      continue;
    }

    const url = canonicalizeJobUrl(rawUrl);
    const jkMatch = url.match(/[?&]jk=([^&]+)/i);
    const { company, location, snippet } =
      extractCompanyLocationSnippet(trailingLines);

    leads.push({
      source: 'indeed',
      externalId: jkMatch?.[1],
      title,
      company: company || 'Unknown company',
      location,
      description: snippet,
      remote: inferRemote(`${title} ${location ?? ''} ${snippet ?? ''}`),
      url,
      metadata: {
        ingestedVia: 'email_alert',
        alertSender: email.from || null,
        alertSubject: email.subject || null,
      },
    });
  }

  if (leads.length === 0 && email.text) {
    return parsePlainTextLinks(email, 'indeed', /https?:\/\/[^\s]*indeed\.com\/(?:viewjob|rc\/clk)[^\s]*/gi);
  }

  return leads;
}

function parseGenericAtsAlert(
  email: RawAlertEmail,
  subject: string,
): DiscoveredJobLead[] {
  const combined = `${email.html ?? ''}\n${email.text ?? ''}`;
  const leads: DiscoveredJobLead[] = [];
  const atsRegex =
    /https?:\/\/(?:boards\.greenhouse\.io\/([a-z0-9_-]+)\/jobs\/(\d+)|jobs\.lever\.co\/([a-z0-9_-]+)\/([a-f0-9-]+))[^\s"'<>]*/gi;

  let match: RegExpExecArray | null;
  while ((match = atsRegex.exec(combined)) !== null) {
    const url = canonicalizeJobUrl(match[0]);
    const isGreenhouse = Boolean(match[1]);
    const source: JobLeadSource = isGreenhouse ? 'greenhouse' : 'lever';
    const companySlug = match[1] || match[3] || 'Unknown company';
    const externalId = match[2] || match[4];

    leads.push({
      source,
      externalId,
      title: subject.trim() || `Role at ${formatSlugAsName(companySlug)}`,
      company: formatSlugAsName(companySlug),
      url,
      metadata: {
        ingestedVia: 'email_alert',
        alertSender: email.from || null,
        alertSubject: email.subject || null,
      },
    });
  }

  return leads;
}

function parsePlainTextLinks(
  email: RawAlertEmail,
  source: JobLeadSource,
  urlPattern: RegExp,
): DiscoveredJobLead[] {
  const leads: DiscoveredJobLead[] = [];
  const lines = (email.text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const matches = line.match(urlPattern);
    if (!matches) {
      continue;
    }

    for (const rawUrl of matches) {
      const url = canonicalizeJobUrl(rawUrl);
      const prevLine = i > 0 ? lines[i - 1] : '';
      const prevPrevLine = i > 1 ? lines[i - 2] : '';

      const title =
        prevLine && !/^https?:\/\//i.test(prevLine)
          ? prevLine
          : email.subject || 'Job Alert Lead';
      const company =
        prevPrevLine && !/^https?:\/\//i.test(prevPrevLine)
          ? prevPrevLine
          : 'Unknown company';

      leads.push({
        source,
        title,
        company,
        remote: inferRemote(title),
        url,
        metadata: {
          ingestedVia: 'email_alert',
          alertSender: email.from || null,
          alertSubject: email.subject || null,
        },
      });
    }
  }

  return leads;
}

function extractCompanyAndLocation(lines: string[]): {
  company?: string;
  location?: string;
} {
  const meaningful = lines.filter(
    (line) =>
      line.length >= 2 &&
      !isGenericActionLabel(line) &&
      !/^(actively recruiting|be an early applicant|easy apply|promoted|posted \d+|just posted|new)$/i.test(
        line,
      ),
  );

  if (meaningful.length === 0) {
    return {};
  }

  // Handle "Company · Location" or "Company - Location"
  const first = meaningful[0];
  const sepMatch = first.match(/^(.+?)\s*[·•|]\s*(.+)$/);
  if (sepMatch) {
    return {
      company: sepMatch[1].trim(),
      location: sepMatch[2].trim(),
    };
  }

  return {
    company: meaningful[0],
    location: meaningful[1],
  };
}

function extractCompanyLocationSnippet(lines: string[]): {
  company?: string;
  location?: string;
  snippet?: string;
} {
  const meaningful = lines.filter(
    (line) =>
      line.length >= 2 &&
      !isGenericActionLabel(line) &&
      !/^(easily apply|responsive employer|just posted|new)$/i.test(line),
  );

  if (meaningful.length === 0) {
    return {};
  }

  const first = meaningful[0];
  const sepMatch = first.match(/^(.+?)\s*[-·•|]\s*(.+)$/);
  if (sepMatch) {
    return {
      company: sepMatch[1].trim(),
      location: sepMatch[2].trim(),
      snippet: meaningful.slice(1).join(' ').slice(0, 400) || undefined,
    };
  }

  return {
    company: meaningful[0],
    location: meaningful[1],
    snippet: meaningful.slice(2).join(' ').slice(0, 400) || undefined,
  };
}

function deduplicateLeads(leads: DiscoveredJobLead[]): DiscoveredJobLead[] {
  const seen = new Set<string>();
  const unique: DiscoveredJobLead[] = [];

  for (const lead of leads) {
    const key = `${lead.source}:${lead.url}`;
    if (!lead.url || seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(lead);
  }

  return unique;
}

function isGenericActionLabel(text: string): boolean {
  return /^(apply now|view job|see all jobs|view more|unsubscribe|manage alerts|easy apply|apply|save|learn more|click here)$/i.test(
    text.trim(),
  );
}

function stripHtml(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/td|\/h[1-6])\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  );
}

function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => cleanText(line))
    .filter(Boolean);
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)));
}

function inferRemote(text: string): boolean {
  return /\bremote\b/i.test(text);
}

export function formatSlugAsName(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
