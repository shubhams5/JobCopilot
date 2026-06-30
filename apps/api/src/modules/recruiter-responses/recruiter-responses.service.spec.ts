import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { SentEmailEntity } from '../email/sent-email.entity';
import { RecruiterResponseEntity } from './recruiter-response.entity';
import { RecruiterResponsesService } from './recruiter-responses.service';

type RecruiterResponseRepositoryMock = {
  create: jest.Mock<RecruiterResponseEntity, [Partial<RecruiterResponseEntity>]>;
  save: jest.Mock<Promise<RecruiterResponseEntity>, [RecruiterResponseEntity]>;
  findOne: jest.Mock<Promise<RecruiterResponseEntity | null>, [object]>;
};

type ApplicationRepositoryMock = {
  findOne: jest.Mock<Promise<ApplicationEntity | null>, [object]>;
};

type RecruiterRepositoryMock = {
  findOne: jest.Mock<Promise<RecruiterEntity | null>, [object]>;
};

type SentEmailRepositoryMock = {
  findOne: jest.Mock<Promise<SentEmailEntity | null>, [object]>;
};

describe('RecruiterResponsesService', () => {
  let service: RecruiterResponsesService;
  let recruiterResponsesRepository: RecruiterResponseRepositoryMock;
  let applicationsRepository: ApplicationRepositoryMock;

  beforeEach(() => {
    recruiterResponsesRepository = {
      create: jest.fn((entity) => entity as RecruiterResponseEntity),
      save: jest.fn(async (entity) => ({
        ...entity,
        id: 'response-1',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      })),
      findOne: jest.fn(async (_query: object) => ({
        id: 'response-1',
        application: {
          id: 'application-1',
          company: 'Acme',
          role: 'Backend Engineer',
        },
        recruiter: {
          id: 'recruiter-1',
          name: 'Taylor',
        },
        sentEmail: null,
        responseType: 'Email',
        receivedAt: new Date('2026-01-01T12:00:00.000Z'),
        notes: 'Asked to schedule a call.',
        outcome: 'Positive',
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      }) as RecruiterResponseEntity),
    };
    applicationsRepository = {
      findOne: jest.fn(async (_query: object) => ({
        id: 'application-1',
        company: 'Acme',
        role: 'Backend Engineer',
        recruiter: {
          id: 'recruiter-1',
          name: 'Taylor',
        },
      }) as ApplicationEntity),
    };

    service = new RecruiterResponsesService(
      recruiterResponsesRepository as unknown as Repository<RecruiterResponseEntity>,
      applicationsRepository as unknown as Repository<ApplicationEntity>,
      { findOne: jest.fn(async (_query: object) => null) } as unknown as Repository<RecruiterEntity>,
      { findOne: jest.fn(async (_query: object) => null) } as unknown as Repository<SentEmailEntity>,
    );
  });

  it('creates a recruiter response linked to an application', async () => {
    const result = await service.create({
      applicationId: 'application-1',
      responseType: 'Email',
      receivedAt: '2026-01-01T12:00:00.000Z',
      outcome: 'Positive',
      notes: 'Asked to schedule a call.',
    });

    expect(recruiterResponsesRepository.save).toHaveBeenCalled();
    expect(result).toEqual(
      expect.objectContaining({
        applicationId: 'application-1',
        company: 'Acme',
        outcome: 'Positive',
        responseType: 'Email',
      }),
    );
  });

  it('rejects creation when the application does not exist', async () => {
    applicationsRepository.findOne.mockResolvedValueOnce(null);

    await expect(
      service.create({
        applicationId: 'missing-application',
        responseType: 'Email',
        receivedAt: '2026-01-01T12:00:00.000Z',
        outcome: 'Positive',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(recruiterResponsesRepository.save).not.toHaveBeenCalled();
  });
});
