import { ApplyListingCandidate } from './job-apply-adapter';

/**
 * Naukri Recommended jobs API shape (captured from network as jrecom-jobs.json):
 * { noOfJobs, jobDetails: [{ title, companyName, jobId, jdURL, tagsAndSkills,
 *   jobDescription, placeholders: [{ type, label }], ... }] }
 */
export type NaukriRecommendedJobDetail = {
  title?: string;
  companyName?: string;
  jobId?: string | number;
  jdURL?: string;
  tagsAndSkills?: string;
  jobDescription?: string;
  experienceText?: string;
  placeholders?: Array<{ type?: string; label?: string }>;
  showMultipleApply?: boolean;
  companyApplyJob?: boolean;
  salaryDetail?: {
    minimumSalary?: number;
    maximumSalary?: number;
  };
};

export type NaukriRecommendedJobsResponse = {
  noOfJobs?: number;
  jobDetails?: NaukriRecommendedJobDetail[];
};

export function isNaukriRecommendedJobsPayload(
  payload: unknown,
): payload is NaukriRecommendedJobsResponse {
  if (!payload || typeof payload !== 'object') {
    return false;
  }
  const record = payload as Record<string, unknown>;
  return Array.isArray(record.jobDetails);
}

export function parseNaukriRecommendedJobsPayload(
  payload: unknown,
): ApplyListingCandidate[] {
  if (!isNaukriRecommendedJobsPayload(payload)) {
    return [];
  }

  const listings: ApplyListingCandidate[] = [];
  for (const job of payload.jobDetails ?? []) {
    const listing = mapNaukriRecommendedJob(job);
    if (listing) {
      listings.push(listing);
    }
  }
  return listings;
}

export function mapNaukriRecommendedJob(
  job: NaukriRecommendedJobDetail,
): ApplyListingCandidate | null {
  const title = cleanText(job.title);
  if (!title) {
    return null;
  }

  const company = cleanText(job.companyName) || 'Unknown company';
  const url = buildNaukriJobUrl(job);
  if (!url) {
    return null;
  }

  const location = placeholderLabel(job.placeholders, 'location');
  const experience = placeholderLabel(job.placeholders, 'experience');
  const salary = placeholderLabel(job.placeholders, 'salary');
  const skills = cleanText(job.tagsAndSkills);
  const descriptionHtml = cleanText(job.jobDescription);
  const descriptionText = stripHtml(descriptionHtml);

  const description = [
    descriptionText,
    skills ? `Key skills: ${skills}` : '',
    experience ? `Experience: ${experience}` : '',
    salary ? `Salary: ${salary}` : '',
    cleanText(job.experienceText)
      ? `Level: ${cleanText(job.experienceText)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    title,
    company,
    url,
    externalId: job.jobId != null ? String(job.jobId) : undefined,
    location: location || undefined,
    easyApply: job.companyApplyJob === false || job.showMultipleApply === true,
    description: description || `${title} at ${company}`,
  };
}

function buildNaukriJobUrl(job: NaukriRecommendedJobDetail): string | null {
  const jdUrl = cleanText(job.jdURL);
  if (jdUrl) {
    if (jdUrl.startsWith('http')) {
      return jdUrl;
    }
    return `https://www.naukri.com${jdUrl.startsWith('/') ? '' : '/'}${jdUrl}`;
  }

  const jobId = job.jobId != null ? String(job.jobId).trim() : '';
  if (jobId) {
    return `https://www.naukri.com/job-listings-${jobId}`;
  }

  return null;
}

function placeholderLabel(
  placeholders: NaukriRecommendedJobDetail['placeholders'],
  type: string,
): string {
  const match = (placeholders ?? []).find(
    (item) => (item.type ?? '').toLowerCase() === type.toLowerCase(),
  );
  return cleanText(match?.label) ?? '';
}

function cleanText(value?: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
