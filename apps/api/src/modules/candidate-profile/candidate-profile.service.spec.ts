import { BadRequestException } from '@nestjs/common';
import { CandidateProfileService } from './candidate-profile.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';

type CandidateMemoryServiceMock = {
  getCandidate: jest.Mock;
  updateCandidate: jest.Mock;
  resolveResumePathForCandidate: jest.Mock;
};

describe('CandidateProfileService', () => {
  let service: CandidateProfileService;
  let candidateMemoryService: CandidateMemoryServiceMock;

  beforeEach(() => {
    candidateMemoryService = {
      getCandidate: jest.fn(async () => ({
        id: 'memory-1',
        fullName: 'Alex Developer',
        email: 'alex@example.com',
        phone: '+919999999999',
        linkedinUrl: 'https://linkedin.com/in/alex',
        githubUrl: null,
        portfolioUrl: null,
        location: 'Pune',
        dateOfBirth: null,
        currentCompany: null,
        currentDesignation: null,
        totalExperienceMonths: null,
        noticePeriodDays: null,
        currentCTC: null,
        expectedCTC: null,
        preferredLocations: ['Pune'],
        preferredRoles: ['Backend Engineer'],
        professionalSummary: null,
        backendSkills: ['TypeScript', 'NestJS'],
        frontendSkills: [],
        databaseSkills: [],
        cloudSkills: [],
        devopsSkills: [],
        aiSkills: ['RAG'],
        softSkills: [],
        workHistory: [],
        education: [],
        achievements: [],
        resumeFileId: 'file-uuid-123',
        resumeText: null,
        resumeVersion: null,
        screeningAnswers: { 'notice period': '30 days' },
        allowRemote: true,
        allowHybrid: true,
        allowRelocation: true,
        autoGenerateCoverLetter: true,
        autoGenerateRecruiterMessage: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })),
      updateCandidate: jest.fn(async () => ({})),
      resolveResumePathForCandidate: jest.fn(async () => ({
        resumeFileId: 'file-uuid-123',
        filePath: '/uploads/resumes/file-uuid-123__resume.pdf',
      })),
    };

    service = new CandidateProfileService(
      candidateMemoryService as unknown as CandidateMemoryService,
    );
  });

  it('keeps resumeFileId separate from resumePath in compatibility responses', async () => {
    const result = await service.get();

    expect(result.id).toBe('memory-1');
    expect(result.answerBank).toEqual({ 'notice period': '30 days' });
    expect(result.fullName).toBe('Alex Developer');
    expect(result.resumeFileId).toBe('file-uuid-123');
    expect(result.resumePath).toBeNull();
  });

  it('resolves resumeFileId through storage in getProfileForMerge instead of passing opaque id', async () => {
    const merged = await service.getProfileForMerge();

    expect(
      candidateMemoryService.resolveResumePathForCandidate,
    ).toHaveBeenCalledWith('file-uuid-123');
    expect(merged.profile.resumeFileId).toBe('file-uuid-123');
    expect(merged.resolvedResumePath).toBe(
      '/uploads/resumes/file-uuid-123__resume.pdf',
    );
  });

  it('propagates clear error when stored resumeFileId cannot be resolved', async () => {
    candidateMemoryService.resolveResumePathForCandidate.mockRejectedValue(
      new BadRequestException(
        'Resume file "file-uuid-123" could not be found in storage. Please upload your resume again.',
      ),
    );

    await expect(service.getProfileForMerge()).rejects.toThrow(
      'Please upload your resume again',
    );
  });

  it('upserts through candidate memory using resumeFileId', async () => {
    const result = await service.upsert({
      fullName: 'Alex Developer',
      email: 'alex@example.com',
      resumeFileId: 'file-uuid-123',
      answerBank: { 'notice period': '30 days' },
      defaultSource: 'linkedin',
      defaultQuery: 'Backend Engineer',
    });

    expect(candidateMemoryService.updateCandidate).toHaveBeenCalledWith(
      expect.objectContaining({
        resumeFileId: 'file-uuid-123',
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        id: 'memory-1',
        fullName: 'Alex Developer',
        email: 'alex@example.com',
        answerBank: { 'notice period': '30 days' },
        defaultQuery: 'Backend Engineer',
      }),
    );
  });
});
