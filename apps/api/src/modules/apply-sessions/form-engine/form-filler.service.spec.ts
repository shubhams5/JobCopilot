import { Page } from 'playwright';
import { ApplyProgressHub } from '../apply-progress.hub';
import {
  classifyActionButtonText,
  detectSubmissionEvidence,
  FormFillerService,
} from './form-filler.service';

type MockButtonSpec = {
  selector: string;
  text: string;
  visible?: boolean;
  disabled?: boolean;
  onClick?: () => void;
};

function createMockPage(options: {
  initialUrl: string;
  buttons: MockButtonSpec[];
  bodyText?: () => string;
  alertTexts?: () => string[];
}) {
  let currentUrl = options.initialUrl;
  const clicked: string[] = [];

  const page = {
    url: jest.fn(() => currentUrl),
    waitForLoadState: jest.fn(async () => undefined),
    locator: jest.fn((selector: string) => {
      if (selector === 'body') {
        return {
          innerText: jest.fn(async () => options.bodyText?.() ?? ''),
        };
      }
      if (selector.includes('role="alert"')) {
        return {
          allInnerTexts: jest.fn(async () => options.alertTexts?.() ?? []),
        };
      }
      const matching = options.buttons.filter((btn) => btn.selector === selector);
      return {
        count: jest.fn(async () => matching.length),
        nth: jest.fn((index: number) => {
          const btn = matching[index];
          return {
            isVisible: jest.fn(async () => btn?.visible ?? true),
            isDisabled: jest.fn(async () => btn?.disabled ?? false),
            innerText: jest.fn(async () => btn?.text ?? ''),
            getAttribute: jest.fn(async () => null),
            click: jest.fn(async () => {
              if (!btn) {
                throw new Error('Missing button');
              }
              clicked.push(btn.text);
              btn.onClick?.();
            }),
          };
        }),
      };
    }),
  };

  return {
    page: page as unknown as Page,
    clicked,
    setUrl: (url: string) => {
      currentUrl = url;
    },
  };
}

describe('FormFillerService submission reliability', () => {
  const service = new FormFillerService({
    emit: jest.fn(),
  } as unknown as ApplyProgressHub);

  it.each(['Next', 'Continue', 'Review', 'Save and continue', 'Review application'])(
    'classifies "%s" as navigation, never final_submit',
    (label) => {
      expect(classifyActionButtonText(label, true)).toBe('navigation');
      expect(classifyActionButtonText(label, false)).toBe('navigation');
    },
  );

  it.each(['Submit', 'Submit application', 'Send application', 'Complete application'])(
    'classifies "%s" as final_submit',
    (label) => {
      expect(classifyActionButtonText(label, false)).toBe('final_submit');
    },
  );

  it('does not treat Next, Continue, or Review buttons as submission', async () => {
    const { page, clicked } = createMockPage({
      initialUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      buttons: [
        { selector: 'button[type="submit"]', text: 'Next' },
        { selector: 'button', text: 'Continue' },
        { selector: 'button', text: 'Review' },
      ],
    });

    const result = await service.submit(page);

    expect(result.status).toBe('navigation_only');
    expect(clicked).toEqual([]);
  });

  it('returns unverified when Submit click produces no confirmation evidence', async () => {
    const { page, clicked } = createMockPage({
      initialUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      buttons: [{ selector: 'button[type="submit"]', text: 'Submit application' }],
      bodyText: () => 'Application form',
    });

    const result = await service.submit(page);

    expect(clicked).toEqual(['Submit application']);
    expect(result.status).toBe('unverified');
    expect(result.evidence).toBeUndefined();
  });

  it('returns verified when Submit click shows confirmation text', async () => {
    let submitted = false;
    const { page } = createMockPage({
      initialUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      buttons: [
        {
          selector: 'button[type="submit"]',
          text: 'Submit application',
          onClick: () => {
            submitted = true;
          },
        },
      ],
      bodyText: () =>
        submitted
          ? 'Thank you for applying! Your application has been received.'
          : 'Application form',
    });

    const result = await service.submit(page);

    expect(result.status).toBe('verified');
    expect(result.evidence?.type).toBe('confirmation_text');
  });

  it('returns verified with confirmationId when a reference number appears', async () => {
    const { page } = createMockPage({
      initialUrl: 'https://jobs.lever.co/acme/123/apply',
      buttons: [{ selector: 'button[type="submit"]', text: 'Submit' }],
      bodyText: () => 'Confirmation ID: APP-98421',
    });

    const result = await service.submit(page);

    expect(result.status).toBe('verified');
    expect(result.confirmationId).toBe('APP-98421');
    expect(result.evidence?.type).toBe('confirmation_id');
  });

  it('returns verified when URL transitions to a confirmation page', async () => {
    const mock = createMockPage({
      initialUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      buttons: [
        {
          selector: 'button[type="submit"]',
          text: 'Submit application',
          onClick: () => {
            mock.setUrl('https://boards.greenhouse.io/acme/jobs/123/confirmation');
          },
        },
      ],
      bodyText: () => 'Done',
    });

    const result = await service.submit(mock.page);

    expect(result.status).toBe('verified');
    expect(result.evidence?.type).toBe('url_transition');
  });

  it('returns unverified when validation error alert is visible after submit click', async () => {
    const { page } = createMockPage({
      initialUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      buttons: [{ selector: 'button[type="submit"]', text: 'Submit application' }],
      bodyText: () => 'Please fix the errors below',
      alertTexts: () => ['This field is required'],
    });

    const result = await service.submit(page);

    expect(result.status).toBe('unverified');
  });

  it('detectSubmissionEvidence ignores login redirect URLs', () => {
    const detected = detectSubmissionEvidence({
      beforeUrl: 'https://jobs.example.com/apply',
      afterUrl: 'https://jobs.example.com/login?next=confirmation',
      bodyText: 'Sign in',
    });

    expect(detected.evidence).toBeUndefined();
  });
});
