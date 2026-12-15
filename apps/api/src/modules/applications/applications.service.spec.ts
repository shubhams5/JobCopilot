import { BadRequestException } from '@nestjs/common';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { Repository } from 'typeorm';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { FollowupsService } from '../followups/followups.service';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { ApplicationEntity } from './application.entity';
import { ApplicationsService } from './applications.service';

type ApplicationRepositoryMock = {
  create: jest.Mock<ApplicationEntity, [Partial<ApplicationEntity>]>;
  save: jest.Mock<Promise<ApplicationEntity>, [ApplicationEntity]>;
  findOne: jest.Mock<Promise<ApplicationEntity | null>, [object]>;
};

type RecruiterRepositoryMock = {
  findOne: jest.Mock<Promise<RecruiterEntity | null>, [object]>;
};

type EmailTemplateRepositoryMock = {
  findOne: jest.Mock<Promise<EmailTemplateEntity | null>, [object]>;
};

type FollowupsServiceMock = {
  create: jest.Mock<Promise<object>, [object]>;
};

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let applicationsRepository: ApplicationRepositoryMock;
  let recruitersRepository: RecruiterRepositoryMock;
  let emailTemplatesRepository: EmailTemplateRepositoryMock;
  let followupsService: FollowupsServiceMock;

  beforeEach(() => {
    applicationsRepository = {
      create: jest.fn((entity) => entity as ApplicationEntity),
      save: jest.fn(async (entity) => ({
        ...entity,
        id: 'application-1',
      })),
      findOne: jest.fn(async (_query: object) => ({
        id: 'application-1',
        company: 'Acme',
        role: 'Backend Engineer',
        status: ApplicationStatus.APPLIED,
      } as ApplicationEntity)),
    };
    recruitersRepository = {
      findOne: jest.fn(async (_query: object) => null),
    };
    emailTemplatesRepository = {
      findOne: jest.fn(
        async (_query: object) => ({ id: 'template-1' }) as EmailTemplateEntity,
      ),
    };
    followupsService = {
      create: jest.fn(async (_dto: object) => ({ id: 'followup-1' })),
    };

    service = new ApplicationsService(
      applicationsRepository as unknown as Repository<ApplicationEntity>,
      recruitersRepository as unknown as Repository<RecruiterEntity>,
      emailTemplatesRepository as unknown as Repository<EmailTemplateEntity>,
      followupsService as unknown as FollowupsService,
    );
  });

  it('creates a scheduled follow-up when autoFollowup is provided', async () => {
    await service.create({
      company: 'Acme',
      role: 'Backend Engineer',
      status: ApplicationStatus.APPLIED,
      autoFollowup: {
        templateId: 'template-1',
        delayDays: 3,
        recipientEmail: 'recruiter@example.com',
        notes: 'Follow up after application.',
      },
    });

    expect(followupsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'application-1',
        templateId: 'template-1',
        recipientEmail: 'recruiter@example.com',
        notes: 'Follow up after application.',
      }),
    );
  });

  it('rejects autoFollowup without a template', async () => {
    await expect(
      service.create({
        company: 'Acme',
        role: 'Backend Engineer',
        status: ApplicationStatus.APPLIED,
        autoFollowup: {
          recipientEmail: 'recruiter@example.com',
        },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(applicationsRepository.save).not.toHaveBeenCalled();
    expect(followupsService.create).not.toHaveBeenCalled();
  });

  it('filters applications by dueToday using YYYY-MM-DD date', async () => {
    const find = jest.fn().mockResolvedValue([]);
    (applicationsRepository as unknown as { find: jest.Mock }).find = find;

    await service.findAll({ dueToday: 'true' });

    const today = new Date().toISOString().slice(0, 10);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dueDate: today },
      }),
    );
  });
});
