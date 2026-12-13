import { Locator, Page } from 'playwright';
import { resolveStoredResumePath } from '../candidate-memory/resume-storage.util';
import { JobLeadSource } from '../job-discovery/job-lead.entity';
import {
  ApplicationFormAdapter,
  ApplicationFormFillContext,
  ApplicationFormFillResult,
  createAutomationLog,
} from './application-form-adapter';
import { CandidateProfileDto } from './application-automation.dto';
import { AutomationFieldResult } from './automation-run.entity';

type FieldDefinition = {
  field: keyof CandidateProfileDto;
  selectors: string[];
};

const COMMON_FIELDS: FieldDefinition[] = [
  {
    field: 'fullName',
    selectors: [
      'input[name*="name" i]',
      'input[id*="name" i]',
      'input[aria-label*="name" i]',
      'input[placeholder*="name" i]',
    ],
  },
  {
    field: 'email',
    selectors: [
      'input[type="email"]',
      'input[name*="email" i]',
      'input[id*="email" i]',
      'input[aria-label*="email" i]',
    ],
  },
  {
    field: 'phone',
    selectors: [
      'input[type="tel"]',
      'input[name*="phone" i]',
      'input[id*="phone" i]',
      'input[aria-label*="phone" i]',
      'input[placeholder*="phone" i]',
    ],
  },
  {
    field: 'location',
    selectors: [
      'input[name*="location" i]',
      'input[id*="location" i]',
      'input[aria-label*="location" i]',
      'input[placeholder*="location" i]',
    ],
  },
  {
    field: 'linkedInUrl',
    selectors: [
      'input[name*="linkedin" i]',
      'input[id*="linkedin" i]',
      'input[aria-label*="linkedin" i]',
      'input[placeholder*="linkedin" i]',
    ],
  },
  {
    field: 'githubUrl',
    selectors: [
      'input[name*="github" i]',
      'input[id*="github" i]',
      'input[aria-label*="github" i]',
      'input[placeholder*="github" i]',
    ],
  },
  {
    field: 'portfolioUrl',
    selectors: [
      'input[name*="portfolio" i]',
      'input[id*="portfolio" i]',
      'input[aria-label*="portfolio" i]',
      'input[placeholder*="portfolio" i]',
      'input[name*="website" i]',
      'input[id*="website" i]',
    ],
  },
  {
    field: 'coverLetter',
    selectors: [
      'textarea[name*="cover" i]',
      'textarea[id*="cover" i]',
      'textarea[aria-label*="cover" i]',
      'textarea[placeholder*="cover" i]',
      'textarea[name*="message" i]',
    ],
  },
];

class BrowserApplicationFormAdapter implements ApplicationFormAdapter {
  constructor(readonly source: JobLeadSource) {}

  async fill({
    page,
    profile,
  }: ApplicationFormFillContext): Promise<ApplicationFormFillResult> {
    const fields: AutomationFieldResult[] = [];
    const logs = [
      createAutomationLog(
        'info',
        `Opened ${this.source} application form in assistive mode.`,
      ),
    ];

    for (const definition of COMMON_FIELDS) {
      fields.push(await this.fillField(page, profile, definition));
    }

    fields.push(await this.attachResume(page, profile));
    logs.push(
      createAutomationLog(
        'warning',
        'Final submit was not clicked. Review the form in the browser and submit manually.',
      ),
    );

    return {
      fields,
      logs,
    };
  }

  private async fillField(
    page: Page,
    profile: CandidateProfileDto,
    definition: FieldDefinition,
  ): Promise<AutomationFieldResult> {
    const value = profile[definition.field];

    if (!value) {
      return {
        field: definition.field,
        selector: definition.selectors[0],
        status: 'skipped',
        reason: 'No profile value supplied.',
      };
    }

    const locator = await this.firstVisibleLocator(page, definition.selectors);

    if (!locator) {
      return {
        field: definition.field,
        selector: definition.selectors[0],
        status: 'missing',
        reason: 'No matching visible field was found.',
      };
    }

    const selector = await locator.evaluate((element) => {
      const tag = element.tagName.toLowerCase();
      const id = element.getAttribute('id');
      const name = element.getAttribute('name');
      const ariaLabel = element.getAttribute('aria-label');

      if (id) {
        return `${tag}#${id}`;
      }

      if (name) {
        return `${tag}[name="${name}"]`;
      }

      if (ariaLabel) {
        return `${tag}[aria-label="${ariaLabel}"]`;
      }

      return tag;
    });
    await locator.fill(String(value), {
      timeout: getFillTimeoutMs(),
    });

    return {
      field: definition.field,
      selector,
      status: 'filled',
    };
  }

  private async attachResume(
    page: Page,
    profile: CandidateProfileDto,
  ): Promise<AutomationFieldResult> {
    if (!profile.resumeFileId) {
      return {
        field: 'resumeFileId',
        selector: 'input[type="file"]',
        status: 'skipped',
        reason: 'No resume file ID supplied.',
      };
    }

    const resolvedPath = resolveStoredResumePath(profile.resumeFileId);
    if (!resolvedPath) {
      return {
        field: 'resumeFileId',
        selector: 'input[type="file"]',
        status: 'missing',
        reason: 'Stored resume file could not be resolved; upload a new resume.',
      };
    }

    const fileInput = await this.firstVisibleLocator(page, [
      'input[type="file"][name*="resume" i]',
      'input[type="file"][id*="resume" i]',
    ]);

    if (!fileInput) {
      return {
        field: 'resumeFileId',
        selector: 'input[type="file"]',
        status: 'missing',
        reason: 'No visible resume file upload field was found.',
      };
    }

    const selector = await fileInput.evaluate((element) => {
      const tag = element.tagName.toLowerCase();
      const id = element.getAttribute('id');
      const name = element.getAttribute('name');
      const ariaLabel = element.getAttribute('aria-label');

      if (id) {
        return `${tag}#${id}`;
      }

      if (name) {
        return `${tag}[name="${name}"]`;
      }

      if (ariaLabel) {
        return `${tag}[aria-label="${ariaLabel}"]`;
      }

      return tag;
    });
    await fileInput.setInputFiles(resolvedPath);

    return {
      field: 'resumeFileId',
      selector,
      status: 'filled',
    };
  }

  private async firstVisibleLocator(page: Page, selectors: string[]) {
    for (const selector of selectors) {
      const locator = page.locator(selector).first();

      if (await isVisible(locator)) {
        return locator;
      }
    }

    return null;
  }
}

export class LinkedInApplicationFormAdapter extends BrowserApplicationFormAdapter {
  constructor() {
    super('linkedin');
  }
}

export class IndeedApplicationFormAdapter extends BrowserApplicationFormAdapter {
  constructor() {
    super('indeed');
  }
}

export class NaukriApplicationFormAdapter extends BrowserApplicationFormAdapter {
  constructor() {
    super('naukri');
  }
}

export class ManualApplicationFormAdapter extends BrowserApplicationFormAdapter {
  constructor() {
    super('manual');
  }
}

async function isVisible(locator: Locator) {
  try {
    return await locator.isVisible({
      timeout: getVisibilityTimeoutMs(),
    });
  } catch {
    return false;
  }
}

function getFillTimeoutMs() {
  return Number(process.env.APPLICATION_AUTOMATION_FILL_TIMEOUT_MS ?? 5000);
}

function getVisibilityTimeoutMs() {
  return Number(process.env.APPLICATION_AUTOMATION_VISIBILITY_TIMEOUT_MS ?? 1000);
}

