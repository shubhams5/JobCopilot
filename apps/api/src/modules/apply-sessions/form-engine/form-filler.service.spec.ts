import { Page } from 'playwright';
import { ApplyProgressHub } from '../apply-progress.hub';
import {
  classifyActionButtonText,
  classifyFileInput,
  detectBlockedFieldReason,
  detectSubmissionEvidence,
  FormFillerService,
  isVoluntaryDisclosureField,
  summarizeValueSafely,
} from './form-filler.service';
import { ApplyFieldAnswer, NormalizedField } from './normalized-field';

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

describe('FormFillerService filling, validation, and safety', () => {
  const service = new FormFillerService({
    emit: jest.fn(),
  } as unknown as ApplyProgressHub);

  it('classifies resume, cover letter, other document, and unknown file inputs', () => {
    expect(
      classifyFileInput({ id: 'resume', label: 'Upload Resume / CV' }),
    ).toBe('resume');
    expect(
      classifyFileInput({ id: 'cl', label: 'Cover Letter (PDF)' }),
    ).toBe('cover_letter');
    expect(
      classifyFileInput({ id: 'cert', label: 'Academic Transcript' }),
    ).toBe('other_document');
    expect(
      classifyFileInput({ id: 'file_1', label: 'Attach document' }),
    ).toBe('unknown');
  });

  it('blocks password, OTP, and CAPTCHA fields and redacts summaries', () => {
    expect(
      detectBlockedFieldReason({ id: 'pw', type: 'password', label: 'Password' }),
    ).toContain('password');
    expect(
      detectBlockedFieldReason({ id: 'otp', type: 'text', label: 'Enter OTP code' }),
    ).toContain('OTP');
    expect(
      detectBlockedFieldReason({ id: 'cap', type: 'text', label: 'CAPTCHA' }),
    ).toContain('CAPTCHA');
    expect(
      summarizeValueSafely(
        { id: 'email', type: 'email', label: 'Email' },
        'secret@example.com',
      ),
    ).toBe('[redacted contact]');
    expect(
      summarizeValueSafely(
        { id: 'pw', type: 'password', label: 'Password' },
        'hunter2',
      ),
    ).toBe('[redacted]');
  });

  it('identifies voluntary disclosure fields', () => {
    expect(isVoluntaryDisclosureField({ id: 'g', label: 'Gender identity' })).toBe(
      true,
    );
    expect(isVoluntaryDisclosureField({ id: 'v', label: 'Veteran status' })).toBe(
      true,
    );
    expect(isVoluntaryDisclosureField({ id: 'n', label: 'Full Name' })).toBe(
      false,
    );
  });

  it('verifies filled text values, detects validationMismatch, and flags missing required fields', async () => {
    const setInputFiles = jest.fn(async () => undefined);
    const controls: Record<
      string,
      {
        count?: number;
        fillError?: Error;
        inputValue?: string;
        filesCount?: number;
      }
    > = {
      '#full-name': { inputValue: 'Alex Developer' },
      '#city': { inputValue: 'Wrong Value' },
      '#resume-upload': { filesCount: 1 },
      '#cover-upload': { filesCount: 0 },
      '#unknown-upload': { filesCount: 0 },
    };

    const page = {
      locator: jest.fn((selector: string) => ({
        first: () => {
          const spec = controls[selector];
          return {
            count: jest.fn(async () => (spec ? (spec.count ?? 1) : 0)),
            fill: jest.fn(async () => {
              if (spec?.fillError) {
                throw spec.fillError;
              }
            }),
            inputValue: jest.fn(async () => spec?.inputValue ?? ''),
            setInputFiles,
            evaluate: jest.fn(async () => spec?.filesCount ?? 0),
          };
        },
      })),
    } as unknown as Page;

    const fields: NormalizedField[] = [
      { id: 'name', selector: '#full-name', type: 'text', label: 'Full Name', required: true },
      { id: 'city', selector: '#city', type: 'text', label: 'City', required: true },
      { id: 'phone', selector: '#phone', type: 'phone', label: 'Phone', required: true },
      { id: 'pw', selector: '#pw', type: 'password', label: 'Password', required: false },
      { id: 'gender', selector: '#gender', type: 'select', label: 'Gender', required: false },
      { id: 'resume', selector: '#resume-upload', type: 'file', label: 'Resume', required: true },
      { id: 'cover', selector: '#cover-upload', type: 'file', label: 'Cover Letter', required: false },
      { id: 'doc', selector: '#unknown-upload', type: 'file', label: 'Attachment', required: false },
    ];

    const answers: ApplyFieldAnswer[] = [
      { fieldId: 'name', label: 'Full Name', value: 'Alex Developer', source: 'memory', verified: true },
      { fieldId: 'city', label: 'City', value: 'Pune', source: 'memory', verified: true },
      { fieldId: 'pw', label: 'Password', value: 'secret123', source: 'user' },
      { fieldId: 'gender', label: 'Gender', value: 'Male', source: 'ai', verified: false },
    ];

    const summary = await service.fill({
      sessionId: 'session-1',
      page,
      fields,
      answers,
      resumePath: '/tmp/resume.pdf',
    });

    expect(summary.results).toHaveLength(fields.length);
    expect(summary.results.find((r) => r.id === 'name')?.status).toBe('filled');
    expect(summary.results.find((r) => r.id === 'city')?.status).toBe('validationMismatch');
    expect(summary.results.find((r) => r.id === 'phone')?.status).toBe('requiresReview');
    expect(summary.results.find((r) => r.id === 'pw')?.status).toBe('skipped');
    expect(summary.results.find((r) => r.id === 'gender')?.status).toBe('requiresReview');
    expect(summary.results.find((r) => r.id === 'resume')?.status).toBe('filled');
    expect(summary.results.find((r) => r.id === 'cover')?.status).toBe('requiresReview');
    expect(summary.results.find((r) => r.id === 'doc')?.status).toBe('requiresReview');

    // Resume must only be uploaded once (to #resume-upload), never to cover letter or unknown file inputs.
    expect(setInputFiles).toHaveBeenCalledTimes(1);
    expect(setInputFiles).toHaveBeenCalledWith('/tmp/resume.pdf');

    expect(summary.missingRequiredFields).toEqual(['City', 'Phone']);
    expect(summary.success).toBe(false);
    expect(summary.filledCount).toBe(2);
  });

  it('reports failed status when Playwright fill throws an error', async () => {
    const page = {
      locator: jest.fn(() => ({
        first: () => ({
          count: jest.fn(async () => 1),
          fill: jest.fn(async () => {
            throw new Error('Element is not editable');
          }),
        }),
      })),
    } as unknown as Page;

    const summary = await service.fill({
      sessionId: 'session-1',
      page,
      fields: [
        { id: 'name', selector: '#name', type: 'text', label: 'Full Name', required: true },
      ],
      answers: [
        { fieldId: 'name', label: 'Full Name', value: 'Alex', source: 'memory', verified: true },
      ],
    });

    expect(summary.results[0].status).toBe('failed');
    expect(summary.results[0].reason).toContain('Element is not editable');
    expect(summary.failedCount).toBe(1);
    expect(summary.filledCount).toBe(0);
    expect(summary.success).toBe(false);
  });

  it('records a failed outcome when clicking the final submit button throws', async () => {
    const submitButton = {
      isVisible: jest.fn(async () => true),
      isDisabled: jest.fn(async () => false),
      innerText: jest.fn(async () => 'Submit Application'),
      getAttribute: jest.fn(async () => null),
      click: jest.fn(async () => {
        throw new Error('Element intercepted by overlay');
      }),
    };

    const page = {
      url: jest.fn(() => 'https://boards.greenhouse.io/acme/jobs/123'),
      locator: jest.fn((selector: string) => {
        if (selector === 'button[type="submit"]') {
          return {
            count: jest.fn(async () => 1),
            nth: jest.fn(() => submitButton),
          };
        }
        return {
          count: jest.fn(async () => 0),
          nth: jest.fn(),
        };
      }),
    } as unknown as Page;

    const result = await service.submit(page);

    expect(result.status).toBe('failed');
    expect(result.clickedButtonText).toBe('Submit Application');
    expect(result.reason).toContain('Element intercepted by overlay');
  });

  it('records an unverified outcome when reading the post-submit page throws', async () => {
    const submitButton = {
      isVisible: jest.fn(async () => true),
      isDisabled: jest.fn(async () => false),
      innerText: jest.fn(async () => 'Submit Application'),
      getAttribute: jest.fn(async () => null),
      click: jest.fn(async () => undefined),
    };

    const page = {
      url: jest.fn(() => 'https://boards.greenhouse.io/acme/jobs/123'),
      waitForLoadState: jest.fn(async () => undefined),
      locator: jest.fn((selector: string) => {
        if (selector === 'button[type="submit"]') {
          return {
            count: jest.fn(async () => 1),
            nth: jest.fn(() => submitButton),
          };
        }
        if (selector === 'body') {
          return {
            innerText: jest.fn(async () => {
              throw new Error('Execution context was destroyed');
            }),
          };
        }
        return {
          count: jest.fn(async () => 0),
          nth: jest.fn(),
          allInnerTexts: jest.fn(async () => []),
        };
      }),
    } as unknown as Page;

    const result = await service.submit(page);

    expect(result.status).toBe('unverified');
    expect(result.clickedButtonText).toBe('Submit Application');
    expect(result.reason).toContain('reading the post-submit page failed');
    expect(result.reason).toContain('Execution context was destroyed');
  });
});
