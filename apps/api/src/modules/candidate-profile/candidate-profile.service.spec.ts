import { CandidateProfileService } from './candidate-profile.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';

type CandidateMemoryServiceMock = {
  getCandidate: jest.Mock;
  updateCandidate: jest.Mock;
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
        resumeFileId: 'resume.pdf',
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
    };

    service = new CandidateProfileService(
      candidateMemoryService as unknown as CandidateMemoryService,
    );
  });

  it('returns compatibility shape from candidate memory', async () => {
    const result = await service.get();

    expect(result.id).toBe('memory-1');
    expect(result.answerBank).toEqual({ 'notice period': '30 days' });
    expect(result.fullName).toBe('Alex Developer');
    expect(result.resumePath).toBe('resume.pdf');
  });

  it('upserts through candidate memory and returns legacy response', async () => {
    const result = await service.upsert({
      fullName: 'Alex Developer',
      email: 'alex@example.com',
      answerBank: { 'notice period': '30 days' },
      defaultSource: 'linkedin',
      defaultQuery: 'Backend Engineer',
    });

    expect(candidateMemoryService.updateCandidate).toHaveBeenCalled();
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
