import type { ApplyFieldAnswer, NormalizedField } from './form-engine/normalized-field';

export type WorkHistoryEntry = {
  company?: string;
  location?: string;
  designation?: string;
  start?: string;
  end?: string;
  highlights?: string[];
};

const COMPANY_RE =
  /^(company|employer|organization|organisation)\*?$/i;
const FROM_RE = /^(from|start(\s*date)?|joining(\s*date)?)\*?$/i;
const TO_RE = /^(to|end(\s*date)?|till|until|last\s*working)\*?$/i;
const ROLE_RE =
  /role\s*description|job\s*description|responsibilit|key\s*achievements|duties|what\s*did\s*you\s*do/i;
const DESIGNATION_RE =
  /^(designation|title|role|position)\*?$/i;

function isCompanyLabel(label: string) {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  if (COMPANY_RE.test(cleaned)) return true;
  // Naukri chat often prefixes with question text; still match trailing Company*
  return /\b(company|employer|organization|organisation)\*?\s*$/i.test(cleaned);
}

function isFromLabel(label: string) {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  return FROM_RE.test(cleaned) || /\b(from|start\s*date)\*?\s*$/i.test(cleaned);
}

function isToLabel(label: string) {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  return TO_RE.test(cleaned) || /\b(to|end\s*date)\*?\s*$/i.test(cleaned);
}

function isRoleLabel(label: string) {
  return ROLE_RE.test(label);
}

function isDesignationLabel(label: string) {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  if (/current\s*(title|designation|role)/i.test(cleaned)) return false;
  return DESIGNATION_RE.test(cleaned);
}

/** Format ISO-ish `2023-12` or `2023` into form-friendly `Dec 2023`. */
export function formatWorkDate(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/present|current|now/i.test(trimmed)) return 'Present';

  const monthYear = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (monthYear) {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const month = Number(monthYear[2]);
    const label = months[month - 1] ?? monthYear[2];
    return `${label} ${monthYear[1]}`;
  }

  if (/^\d{4}$/.test(trimmed)) return trimmed;
  return trimmed;
}

function roleDescription(entry: WorkHistoryEntry): string {
  const highlights = (entry.highlights ?? [])
    .map((h) => String(h).trim())
    .filter(Boolean);
  if (highlights.length) {
    return highlights.join(' ');
  }
  if (entry.designation && entry.company) {
    return `${entry.designation} at ${entry.company}`;
  }
  return entry.designation ?? '';
}

/**
 * Walk form fields in order and fill employment rows from Candidate Memory workHistory.
 * Advances to the next job when a new Company field appears after the current slot has data.
 */
export function mapWorkHistoryFields(
  fields: NormalizedField[],
  workHistory: WorkHistoryEntry[],
): ApplyFieldAnswer[] {
  if (!workHistory.length) return [];

  const answers: ApplyFieldAnswer[] = [];
  let jobIndex = 0;
  let filledAnyForJob = false;

  const resolveValue = (label: string): string | null => {
    const entry = workHistory[jobIndex];
    if (!entry) return null;

    if (isCompanyLabel(label)) {
      if (filledAnyForJob && jobIndex < workHistory.length - 1) {
        jobIndex += 1;
        filledAnyForJob = false;
      }
      const next = workHistory[jobIndex];
      return next?.company?.trim() || null;
    }

    if (isFromLabel(label)) {
      return formatWorkDate(workHistory[jobIndex]?.start) || null;
    }
    if (isToLabel(label)) {
      return formatWorkDate(workHistory[jobIndex]?.end) || null;
    }
    if (isDesignationLabel(label)) {
      return workHistory[jobIndex]?.designation?.trim() || null;
    }
    if (isRoleLabel(label)) {
      return roleDescription(workHistory[jobIndex]) || null;
    }
    return null;
  };

  for (const field of fields) {
    const value = resolveValue(field.label);
    if (!value) continue;
    filledAnyForJob = true;
    answers.push({
      fieldId: field.id,
      label: field.label,
      value,
      source: 'memory',
    });
  }

  return answers;
}

export function isWorkHistoryField(label: string): boolean {
  return (
    isCompanyLabel(label) ||
    isFromLabel(label) ||
    isToLabel(label) ||
    isRoleLabel(label) ||
    isDesignationLabel(label)
  );
}
