import { Repository } from 'typeorm';
import {
  ImapClientLike,
  ImapJobAlertService,
} from './imap-job-alert.service';
import { JobDiscoveryService } from './job-discovery.service';
import { JobLeadsService } from './job-leads.service';
import { ProcessedAlertEmailEntity } from './processed-alert-email.entity';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('JobDiscoveryService & ImapJobAlertService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('fetches and persists leads from Greenhouse and Lever public APIs', async () => {
    const createdLeads: Array<Record<string, unknown>> = [];
    const jobLeadsService = {
      create: jest.fn(async (dto: Record<string, unknown>) => {
        createdLeads.push(dto);
        return dto;
      }),
    } as unknown as JobLeadsService;

    const imapService = {
      isConfigured: jest.fn().mockReturnValue(false),
      ingestFromInbox: jest.fn().mockResolvedValue({
        configured: false,
        scanned: 0,
        skippedAlreadyProcessed: 0,
        processed: 0,
        discovered: 0,
        saved: 0,
        errors: [],
      }),
    } as unknown as ImapJobAlertService;

    const service = new JobDiscoveryService(jobLeadsService, imapService);
    service.setFetchImplementation(async (input) => {
      const url = String(input);
      if (url.includes('boards-api.greenhouse.io/v1/boards/acme-co/jobs')) {
        return jsonResponse({
          jobs: [
            {
              id: 101,
              title: 'Senior Backend Engineer',
              absolute_url: 'https://boards.greenhouse.io/acme-co/jobs/101?utm_source=gh',
              location: { name: 'Remote - India' },
              content: '<p>Build Node.js and PostgreSQL services.</p>',
              departments: [{ name: 'Engineering' }],
            },
            {
              id: 102,
              title: 'Sales Representative',
              absolute_url: 'https://boards.greenhouse.io/acme-co/jobs/102',
              location: { name: 'New York' },
              content: '<p>Enterprise sales.</p>',
            },
          ],
        });
      }

      if (url.includes('api.lever.co/v0/postings/orbit-labs')) {
        return jsonResponse([
          {
            id: 'lev-1',
            text: 'Full Stack Engineer',
            hostedUrl: 'https://jobs.lever.co/orbit-labs/lev-1',
            workplaceType: 'remote',
            descriptionPlain: 'TypeScript, React, NestJS experience.',
            categories: {
              location: 'Bengaluru',
              team: 'Platform',
              commitment: 'Full-time',
            },
          },
        ]);
      }

      return jsonResponse({}, 404);
    });

    const summary = await service.fetchNow({
      query: 'Engineer',
      greenhouseBoards: ['acme-co'],
      leverCompanies: ['orbit-labs'],
      includeEmailAlerts: false,
      limit: 10,
    });

    expect(summary.discovered).toBe(2);
    expect(summary.saved).toBe(2);
    expect(summary.errors).toEqual([]);
    expect(createdLeads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: 'greenhouse',
          externalId: '101',
          company: 'Acme Co',
          title: 'Senior Backend Engineer',
          remote: true,
          url: 'https://boards.greenhouse.io/acme-co/jobs/101',
        }),
        expect.objectContaining({
          source: 'lever',
          externalId: 'lev-1',
          company: 'Orbit Labs',
          title: 'Full Stack Engineer',
          remote: true,
          url: 'https://jobs.lever.co/orbit-labs/lev-1',
        }),
      ]),
    );
  });

  it('ingests IMAP alert emails once and skips already-processed message IDs', async () => {
    process.env.JOB_ALERT_IMAP_HOST = 'imap.example.com';
    process.env.JOB_ALERT_IMAP_USER = 'alerts@example.com';
    process.env.JOB_ALERT_IMAP_PASS = 'secret';

    const processedIds = new Set<string>(['<already-seen@linkedin.com>']);
    const processedRepo = {
      findOne: jest.fn(async ({ where }: { where: { messageId: string } }) =>
        processedIds.has(where.messageId)
          ? ({ id: 'existing', messageId: where.messageId } as ProcessedAlertEmailEntity)
          : null,
      ),
      create: jest.fn((data: Partial<ProcessedAlertEmailEntity>) => data as ProcessedAlertEmailEntity),
      save: jest.fn(async (entity: ProcessedAlertEmailEntity) => {
        processedIds.add(entity.messageId);
        return entity;
      }),
    };

    const jobLeadsService = {
      create: jest.fn(async (dto: Record<string, unknown>) => dto),
    } as unknown as JobLeadsService;

    const imapService = new ImapJobAlertService(
      processedRepo as unknown as Repository<ProcessedAlertEmailEntity>,
      jobLeadsService,
    );

    const rawMime = [
      'From: jobalerts-noreply@linkedin.com',
      'Subject: Backend Engineer alerts',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<a href="https://www.linkedin.com/jobs/view/555111222?trk=eml">Backend Engineer</a><div>Helios Corp · Remote</div>',
    ].join('\r\n');

    const mockClient: ImapClientLike = {
      connect: jest.fn().mockResolvedValue(undefined),
      getMailboxLock: jest.fn().mockResolvedValue({ release: jest.fn() }),
      search: jest.fn().mockResolvedValue([10, 11]),
      async *fetch() {
        yield {
          uid: 10,
          envelope: {
            messageId: '<already-seen@linkedin.com>',
            subject: 'Old alert',
          },
          source: Buffer.from(rawMime),
        };
        yield {
          uid: 11,
          envelope: {
            messageId: '<new-alert@linkedin.com>',
            subject: 'Backend Engineer alerts',
          },
          source: Buffer.from(rawMime),
        };
      },
      logout: jest.fn().mockResolvedValue(undefined),
    };

    imapService.setClientFactory(() => mockClient);

    const summary = await imapService.ingestFromInbox();

    expect(summary.configured).toBe(true);
    expect(summary.scanned).toBe(2);
    expect(summary.skippedAlreadyProcessed).toBe(1);
    expect(summary.processed).toBe(1);
    expect(summary.discovered).toBe(1);
    expect(summary.saved).toBe(1);
    expect(summary.errors).toEqual([]);
    expect(jobLeadsService.create).toHaveBeenCalledTimes(1);
    expect(processedRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: '<new-alert@linkedin.com>',
        leadsExtracted: 1,
      }),
    );
  });
});
