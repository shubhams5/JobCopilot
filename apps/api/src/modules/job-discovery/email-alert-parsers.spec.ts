import * as fs from 'fs';
import * as path from 'path';
import {
  canonicalizeJobUrl,
  parseJobAlertEmail,
} from './email-alert-parsers';

function readFixture(name: string) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

describe('email-alert-parsers', () => {
  it('canonicalizes LinkedIn, Indeed, and tracking URLs', () => {
    expect(
      canonicalizeJobUrl(
        'https://www.linkedin.com/comm/jobs/view/3988123456/?trackingId=abc&trk=eml',
      ),
    ).toBe('https://www.linkedin.com/jobs/view/3988123456');

    expect(
      canonicalizeJobUrl(
        'https://in.indeed.com/rc/clk?jk=9a8b7c6d5e4f&from=ja&utm_source=email',
      ),
    ).toBe('https://in.indeed.com/viewjob?jk=9a8b7c6d5e4f');

    expect(
      canonicalizeJobUrl(
        'https://boards.greenhouse.io/acme/jobs/12345?utm_source=alert&gh_src=abc',
      ),
    ).toBe('https://boards.greenhouse.io/acme/jobs/12345?gh_src=abc');
  });

  it('parses LinkedIn job alert fixture and deduplicates CTA links', () => {
    const html = readFixture('linkedin-alert.html');
    const leads = parseJobAlertEmail({
      messageId: '<li-1@linkedin.com>',
      from: 'jobalerts-noreply@linkedin.com',
      subject: 'New jobs for Backend Engineer',
      html,
    });

    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({
      source: 'linkedin',
      externalId: '3988123456',
      title: 'Senior Backend Engineer (Node.js / TypeScript)',
      company: 'Acme Payments',
      location: 'Bengaluru, Karnataka, India (Remote)',
      remote: true,
      url: 'https://www.linkedin.com/jobs/view/3988123456',
    });
    expect(leads[1]).toMatchObject({
      source: 'linkedin',
      externalId: '3988999999',
      title: 'Staff Full Stack Engineer',
      company: 'Northstar Labs',
      location: 'Pune, India',
      remote: false,
      url: 'https://www.linkedin.com/jobs/view/3988999999',
    });
  });

  it('parses Naukri job alert fixture', () => {
    const html = readFixture('naukri-alert.html');
    const leads = parseJobAlertEmail({
      messageId: '<nk-1@naukri.com>',
      from: 'naukrialerts@naukri.com',
      subject: 'Recommended Jobs from Naukri',
      html,
    });

    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({
      source: 'naukri',
      externalId: '250624001234',
      title: 'Senior NestJS Developer',
      company: 'Finscale Technologies',
      location: 'Bengaluru / Bangalore',
      url: 'https://www.naukri.com/job-listings-senior-nestjs-developer-finscale-tech-bengaluru-4-to-8-years-250624001234',
    });
    expect(leads[1]).toMatchObject({
      source: 'naukri',
      externalId: '250624009876',
      title: 'Fullstack React + Node Engineer',
      company: 'CloudPulse',
      location: 'Pune (Remote)',
      remote: true,
    });
  });

  it('parses Indeed job alert fixture with company, location, and snippet', () => {
    const html = readFixture('indeed-alert.html');
    const leads = parseJobAlertEmail({
      messageId: '<ind-1@indeed.com>',
      from: 'alert@indeed.com',
      subject: '5 new TypeScript Engineer jobs',
      html,
    });

    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({
      source: 'indeed',
      externalId: '9a8b7c6d5e4f',
      title: 'Backend TypeScript Engineer',
      company: 'Veridian Systems',
      location: 'Remote, India',
      remote: true,
      url: 'https://in.indeed.com/viewjob?jk=9a8b7c6d5e4f',
    });
    expect(leads[0].description).toContain('TypeScript, PostgreSQL, and Redis');
    expect(leads[1]).toMatchObject({
      source: 'indeed',
      externalId: '1122334455aa',
      title: 'Platform Engineer',
      company: 'Orbit Data',
      location: 'Hyderabad, Telangana',
    });
  });

  it('returns empty array for unrelated emails', () => {
    const leads = parseJobAlertEmail({
      messageId: '<newsletter@example.com>',
      from: 'newsletter@example.com',
      subject: 'Weekly tech news',
      html: '<p>Check out our blog post at <a href="https://example.com/blog">Blog</a></p>',
    });

    expect(leads).toEqual([]);
  });
});
