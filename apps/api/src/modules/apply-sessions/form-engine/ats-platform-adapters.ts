export type AtsPlatform =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workday'
  | 'linkedin'
  | 'naukri'
  | 'unknown';

export type AtsPlatformAdapter = {
  platform: AtsPlatform;
  rootSelectors: string[];
  multiStep: boolean;
  requiresManualReview: boolean;
  nextStepSelectors: string[];
};

const ADAPTERS: Record<AtsPlatform, AtsPlatformAdapter> = {
  greenhouse: {
    platform: 'greenhouse',
    rootSelectors: ['#application_form', '#application', 'form.application-form', 'main form'],
    multiStep: false,
    requiresManualReview: false,
    nextStepSelectors: [],
  },
  lever: {
    platform: 'lever',
    rootSelectors: ['form.application-form', '#application-form', '.application-page form', 'main form'],
    multiStep: false,
    requiresManualReview: false,
    nextStepSelectors: [],
  },
  ashby: {
    platform: 'ashby',
    rootSelectors: ['[class*="ashby-application-form"]', 'form[action*="application"]', 'main form'],
    multiStep: false,
    requiresManualReview: false,
    nextStepSelectors: [],
  },
  workday: {
    platform: 'workday',
    rootSelectors: [
      '[data-automation-id="applyFlow"]',
      '[data-automation-id="jobApplicationPage"]',
      'main form',
      '[role="main"]',
    ],
    multiStep: true,
    requiresManualReview: false,
    nextStepSelectors: [
      'button[data-automation-id="bottom-navigation-next-button"]',
      'button:has-text("Save and Continue")',
      'button:has-text("Next")',
    ],
  },
  linkedin: {
    platform: 'linkedin',
    rootSelectors: ['.jobs-easy-apply-modal', '[role="dialog"] form', '.artdeco-modal__content'],
    multiStep: true,
    requiresManualReview: false,
    nextStepSelectors: [
      'button[aria-label*="Continue to next step"]',
      'button[aria-label*="Review your application"]',
      'button:has-text("Next")',
      'button:has-text("Review")',
    ],
  },
  naukri: {
    platform: 'naukri',
    rootSelectors: [
      '.chatbot_Drawer',
      '.apply-drawer',
      '[class*="apply"][role="dialog"]',
      'form',
    ],
    multiStep: true,
    requiresManualReview: false,
    nextStepSelectors: ['button:has-text("Save")', 'button:has-text("Next")'],
  },
  unknown: {
    platform: 'unknown',
    rootSelectors: ['main form', 'form'],
    multiStep: false,
    requiresManualReview: true,
    nextStepSelectors: [],
  },
};

export function detectAtsPlatform(url: string): AtsPlatform {
  const lower = (url ?? '').toLowerCase();
  if (/greenhouse\.io/.test(lower)) return 'greenhouse';
  if (/lever\.co/.test(lower)) return 'lever';
  if (/ashbyhq\.com/.test(lower)) return 'ashby';
  if (/myworkdayjobs\.com|workday\.com/.test(lower)) return 'workday';
  if (/linkedin\.com/.test(lower)) return 'linkedin';
  if (/naukri\.com/.test(lower)) return 'naukri';
  return 'unknown';
}

export function getAtsPlatformAdapter(url: string): AtsPlatformAdapter {
  return ADAPTERS[detectAtsPlatform(url)];
}
