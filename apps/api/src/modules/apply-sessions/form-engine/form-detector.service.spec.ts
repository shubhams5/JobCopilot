import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Page } from 'playwright';
import {
  detectAtsPlatform,
  getAtsPlatformAdapter,
} from './ats-platform-adapters';
import {
  FormDetectorService,
  normalizeDetectedControls,
} from './form-detector.service';

const FIXTURES_DIR = join(__dirname, 'fixtures');

describe('ATS platform adapters and FormDetectorService', () => {
  it.each([
    ['https://boards.greenhouse.io/acme/jobs/123', 'greenhouse', false, false],
    ['https://jobs.lever.co/acme/abc/apply', 'lever', false, false],
    ['https://jobs.ashbyhq.com/acme/123/application', 'ashby', false, false],
    ['https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/123/apply', 'workday', true, false],
    ['https://www.linkedin.com/jobs/view/123', 'linkedin', true, false],
    ['https://www.naukri.com/job-listings-123', 'naukri', true, false],
    ['https://careers.unknown-corp.example/apply', 'unknown', false, true],
  ] as const)(
    'detects %s as %s (multiStep=%s, requiresManualReview=%s)',
    (url, expectedPlatform, multiStep, requiresManualReview) => {
      expect(detectAtsPlatform(url)).toBe(expectedPlatform);
      const adapter = getAtsPlatformAdapter(url);
      expect(adapter.multiStep).toBe(multiStep);
      expect(adapter.requiresManualReview).toBe(requiresManualReview);
    },
  );

  it('deduplicates duplicate IDs, strips trailing required asterisks, and preserves validation context', () => {
    const fields = normalizeDetectedControls([
      {
        index: 0,
        idAttr: 'answer',
        selector: 'input >> nth=0',
        inputType: 'text',
        label: 'City *',
        required: true,
        validationMessage: 'This field is required',
      },
      {
        index: 1,
        idAttr: 'answer',
        selector: 'input >> nth=1',
        inputType: 'text',
        label: 'State *',
        required: true,
      },
      {
        index: 2,
        idAttr: 'role',
        selector: '#role',
        inputType: 'combobox',
        label: 'Preferred Role',
        required: false,
        options: ['Backend', 'Backend', 'Full Stack'],
      },
    ]);

    expect(fields.map((f) => f.id)).toEqual(['answer', 'answer__2', 'role']);
    expect(fields[0].label).toBe('City');
    expect(fields[0].context).toContain('Validation: This field is required');
    expect(fields[2].type).toBe('select');
    expect(fields[2].options).toEqual(['Backend', 'Full Stack']);
  });

  it('flags unsupported platforms and empty forms for manual review', async () => {
    const detector = new FormDetectorService();

    const unknownPage = {
      url: jest.fn(() => 'https://careers.custom-portal.example/apply'),
      evaluate: jest.fn(async () => [
        {
          index: 0,
          idAttr: 'name',
          selector: '#name',
          inputType: 'text',
          label: 'Name',
          required: true,
        },
      ]),
    } as unknown as Page;

    const unknownResult = await detector.detectWithPlatform(unknownPage);
    expect(unknownResult.platform).toBe('unknown');
    expect(unknownResult.requiresManualReview).toBe(true);
    expect(unknownResult.reason).toContain('Unsupported ATS');

    const emptyGreenhousePage = {
      url: jest.fn(() => 'https://boards.greenhouse.io/acme/jobs/1'),
      evaluate: jest.fn(async () => []),
    } as unknown as Page;

    const emptyResult = await detector.detectWithPlatform(emptyGreenhousePage);
    expect(emptyResult.platform).toBe('greenhouse');
    expect(emptyResult.requiresManualReview).toBe(true);
    expect(emptyResult.reason).toContain('No visible application form controls');
  });

  it('re-detects newly visible fields on Workday multi-step transitions', async () => {
    const detector = new FormDetectorService();
    let step = 1;
    const workdayPage = {
      url: jest.fn(() => 'https://acme.wd5.myworkdayjobs.com/Careers/job/1/apply'),
      evaluate: jest.fn(async () =>
        step === 1
          ? [
              {
                index: 0,
                idAttr: 'wd-name',
                selector: '#wd-name',
                inputType: 'text',
                label: 'Legal Name *',
                required: true,
              },
            ]
          : [
              {
                index: 0,
                idAttr: 'wd-notice',
                selector: '#wd-notice',
                inputType: 'number',
                label: 'Notice Period (Days) *',
                required: true,
              },
            ],
      ),
    } as unknown as Page;

    const step1 = await detector.detectWithPlatform(workdayPage);
    expect(step1.platform).toBe('workday');
    expect(step1.multiStep).toBe(true);
    expect(step1.fields.map((f) => f.id)).toEqual(['wd-name']);

    step = 2;
    const step2 = await detector.detectWithPlatform(workdayPage);
    expect(step2.fields.map((f) => f.id)).toEqual(['wd-notice']);
  });

  it.each([
    ['greenhouse.html', 'application_form'],
    ['lever.html', 'application-form'],
    ['ashby.html', 'ashby-application-form'],
    ['workday-multistep.html', 'data-automation-id="applyFlow"'],
    ['linkedin-easy-apply.html', 'jobs-easy-apply-modal'],
    ['naukri-panel.html', 'chatbot_Drawer'],
  ])('includes saved ATS fixture %s with expected root container marker', (file, marker) => {
    const html = readFileSync(join(FIXTURES_DIR, file), 'utf8');
    expect(html).toContain(marker);
  });
});
