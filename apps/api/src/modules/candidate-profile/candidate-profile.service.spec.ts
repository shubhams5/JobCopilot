import { CandidateProfileService } from './candidate-profile.service';
import { CandidateProfileEntity } from './candidate-profile.entity';
import { Repository } from 'typeorm';

type ProfileRepositoryMock = {
  find: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
};

describe('CandidateProfileService', () => {
  let service: CandidateProfileService;
  let repository: ProfileRepositoryMock;

  beforeEach(() => {
    repository = {
      find: jest.fn(async () => []),
      create: jest.fn((entity) => entity),
      save: jest.fn(async (entity) => ({
        ...entity,
        id: 'profile-1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
    };

    service = new CandidateProfileService(
      repository as unknown as Repository<CandidateProfileEntity>,
    );
  });

  it('returns empty defaults when no profile exists', async () => {
    const result = await service.get();

    expect(result.id).toBeNull();
    expect(result.answerBank).toEqual({});
    expect(result.fullName).toBeNull();
  });

  it('upserts and returns the saved profile', async () => {
    const result = await service.upsert({
      fullName: 'Alex Developer',
      email: 'alex@example.com',
      answerBank: { 'notice period': '30 days' },
      defaultSource: 'linkedin',
      defaultQuery: 'Backend Engineer',
    });

    expect(repository.save).toHaveBeenCalled();
    expect(result).toEqual(
      expect.objectContaining({
        id: 'profile-1',
        fullName: 'Alex Developer',
        email: 'alex@example.com',
        answerBank: { 'notice period': '30 days' },
        defaultSource: 'linkedin',
        defaultQuery: 'Backend Engineer',
      }),
    );
  });
});
