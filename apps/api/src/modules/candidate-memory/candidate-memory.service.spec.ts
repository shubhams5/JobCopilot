import { BadRequestException } from '@nestjs/common';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Repository } from 'typeorm';
import { CandidateMemoryEntity } from './candidate-memory.entity';
import { CandidateMemoryService } from './candidate-memory.service';

function createInMemoryService() {
  let stored: CandidateMemoryEntity | null = null;
  const repo = {
    find: jest.fn(async () => (stored ? [stored] : [])),
    create: jest.fn((data: Partial<CandidateMemoryEntity>) => ({
      id: 'cand-1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      ...data,
    })),
    save: jest.fn(async (entity: CandidateMemoryEntity) => {
      stored = {
        ...entity,
        id: entity.id ?? 'cand-1',
        createdAt: entity.createdAt ?? new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      };
      return stored;
    }),
    query: jest.fn(async () => []),
  };

  const service = new CandidateMemoryService(
    repo as unknown as Repository<CandidateMemoryEntity>,
  );

  return { service, repo, getStored: () => stored };
}

describe('CandidateMemoryService', () => {
  let tempDir: string;
  const prevStorageDir = process.env.RESUME_STORAGE_DIR;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'jc-resumes-'));
    process.env.RESUME_STORAGE_DIR = tempDir;
  });

  afterEach(() => {
    if (prevStorageDir === undefined) {
      delete process.env.RESUME_STORAGE_DIR;
    } else {
      process.env.RESUME_STORAGE_DIR = prevStorageDir;
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds only empty structural values and never personal defaults', async () => {
    const { service } = createInMemoryService();
    const candidate = await service.getCandidate();

    expect(candidate.fullName).toBeNull();
    expect(candidate.email).toBeNull();
    expect(candidate.phone).toBeNull();
    expect(candidate.currentCTC).toBeNull();
    expect(candidate.expectedCTC).toBeNull();
    expect(candidate.noticePeriodDays).toBeNull();
    expect(candidate.resumeText).toBeNull();
    expect(candidate.resumeFileId).toBeNull();
    expect(candidate.backendSkills).toEqual([]);
    expect(candidate.screeningAnswers).toEqual({});
    expect(candidate.factProvenance?.seeded).toBe(false);
  });

  it('keeps cleared fields cleared on subsequent reads', async () => {
    const { service } = createInMemoryService();

    await service.updateCandidate({
      fullName: 'Alex Developer',
      email: 'alex@example.com',
      expectedCTC: 25,
    });
    const afterSet = await service.getCandidate();
    expect(afterSet.fullName).toBe('Alex Developer');
    expect(afterSet.expectedCTC).toBe(25);

    await service.updateCandidate({
      fullName: '',
      expectedCTC: null,
    });
    const afterClear = await service.getCandidate();
    expect(afterClear.fullName).toBeNull();
    expect(afterClear.expectedCTC).toBeNull();
    expect(afterClear.email).toBe('alex@example.com');
  });

  it('rejects resume import when neither file nor text is provided (no hardcoded fallback)', async () => {
    const { service } = createInMemoryService();

    await expect(service.importResume({})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const candidate = await service.getCandidate();
    expect(candidate.resumeText).toBeNull();
  });

  it('fails explicitly on corrupted PDF without loading any fabricated resume text', async () => {
    const { service } = createInMemoryService();

    await expect(
      service.importResume(
        {},
        {
          originalname: 'broken.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('not a real pdf binary'),
          size: 21,
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const candidate = await service.getCandidate();
    expect(candidate.resumeText).toBeNull();
    expect(candidate.factProvenance?.resumeVerified).toBe(false);
  });

  it('imports a real TXT resume without overwriting manual facts and leaves resume unverified', async () => {
    const { service } = createInMemoryService();

    await service.updateCandidate({
      professionalSummary: 'Manually entered summary.',
      backendSkills: ['Go'],
    });

    const sampleResume = `SUMMARY
Imported summary that must not overwrite manual entry.
PROFESSIONAL EXPERIENCE
- Built APIs reducing latency by 40%
SKILLS
Backend: Node.js, TypeScript
Frontend: React
EDUCATION
BSc CS`;

    const imported = await service.importResume(
      {},
      {
        originalname: 'candidate-resume.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from(sampleResume, 'utf8'),
        size: Buffer.byteLength(sampleResume, 'utf8'),
      },
    );

    expect(imported.importStatus).toBe('completed');
    expect(imported.resumeFileId).toBeTruthy();
    expect(imported.professionalSummary).toBe('Manually entered summary.');
    expect(imported.backendSkills).toEqual(['Go']);
    expect(imported.frontendSkills).toEqual(['React']);
    expect(imported.factProvenance?.resumeSource).toBe('import');
    expect(imported.factProvenance?.resumeVerified).toBe(false);

    const resolved = await service.resolveResumePathForCandidate();
    expect(resolved?.resumeFileId).toBe(imported.resumeFileId);
    expect(resolved?.filePath).toContain(imported.resumeFileId!);
  });

  it('returns incomplete status for empty/too-short TXT file without fabricating content', async () => {
    const { service } = createInMemoryService();

    const imported = await service.importResume(
      {},
      {
        originalname: 'tiny.txt',
        mimetype: 'text/plain',
        buffer: Buffer.from('hi', 'utf8'),
        size: 2,
      },
    );

    expect(imported.importStatus).toBe('incomplete');
    expect(imported.importWarning).toContain('no extractable text');
    expect(imported.resumeText).toBeNull();
  });

  it('verifies facts and deletes screening answers cleanly', async () => {
    const { service } = createInMemoryService();

    await service.saveScreeningAnswer({
      question: 'Work authorization',
      answer: 'Yes',
    });
    const verified = await service.verifyFacts({
      sections: ['profile', 'resume'],
      screeningKeys: ['work authorization'],
    });
    expect(verified.factProvenance?.profileVerified).toBe(true);
    expect(verified.factProvenance?.resumeVerified).toBe(true);

    const afterDelete = await service.deleteScreeningAnswer('work authorization');
    expect(afterDelete.screeningAnswers['work authorization']).toBeUndefined();
  });

  it('bulk imports screening answers, skips empty and placeholder values, updates duplicates, and stays idempotent', async () => {
    const { service } = createInMemoryService();

    const first = await service.importScreeningAnswers({
      screeningAnswers: [
        { question: '  Notice period in days  ', answer: '  30  ' },
        { question: 'Current CTC', answer: '<enter current ctc>' },
        { question: 'Expected CTC', answer: '   ' },
        { question: '   ', answer: 'Yes' },
        { question: 'What is your notice period?', answer: '45' },
      ],
    });

    expect(first.added).toBe(1);
    expect(first.updated).toBe(1);
    expect(first.skipped).toEqual([
      { question: 'Current CTC', reason: 'Answer contains placeholder' },
      { question: 'Expected CTC', reason: 'Empty answer' },
      { question: '', reason: 'Empty question' },
    ]);

    const afterFirst = await service.getCandidate();
    expect(Object.keys(afterFirst.screeningAnswers)).toHaveLength(1);
    const storedKey = Object.keys(afterFirst.screeningAnswers)[0];
    expect(afterFirst.screeningAnswers[storedKey]).toBe('45');
    expect(afterFirst.screeningAnswerMeta[storedKey]?.verified).toBe(true);
    expect(afterFirst.screeningAnswerMeta[storedKey]?.source).toBe('user');

    // Repeat import with identical answer is idempotent and creates no duplicates.
    const repeat = await service.importScreeningAnswers({
      screeningAnswers: [
        { question: 'Notice period in days', answer: '45' },
      ],
    });
    expect(repeat).toEqual({ added: 0, updated: 0, skipped: [] });

    const afterRepeat = await service.getCandidate();
    expect(Object.keys(afterRepeat.screeningAnswers)).toHaveLength(1);
    expect(afterRepeat.screeningAnswers[storedKey]).toBe('45');
  });

  it('saves naukri-manual answers with context, flags alternatives instead of overwriting verified answers, and blocks sensitive values', async () => {
    const { service } = createInMemoryService();

    const saved = await service.saveScreeningAnswer({
      question: 'Are you comfortable with night shifts?',
      answer: 'No',
      source: 'naukri-manual',
      context: {
        jobTitle: 'Senior Engineer',
        company: 'Acme Corp',
        jobUrl: 'https://www.naukri.com/job-listings-42',
        capturedAt: '2026-12-16T10:00:00.000Z',
      },
    });
    expect(saved.conflict).toBe(false);
    expect(saved.screeningAnswerMeta[saved.question]?.source).toBe('naukri-manual');
    expect(saved.screeningAnswerMeta[saved.question]?.verified).toBe(true);
    expect(saved.screeningAnswerMeta[saved.question]?.context?.company).toBe('Acme Corp');

    // Differing typed answer must NOT overwrite the verified answer; it is flagged as an alternative.
    const conflict = await service.saveScreeningAnswer({
      question: 'Are you comfortable with night shifts?',
      answer: 'Only occasionally',
      source: 'naukri-manual',
      context: {
        jobTitle: 'Lead Engineer',
        company: 'Beta Inc',
        jobUrl: 'https://www.naukri.com/job-listings-99',
        capturedAt: '2026-12-16T11:00:00.000Z',
      },
    });
    expect(conflict.conflict).toBe(true);
    expect(conflict.screeningAnswers[saved.question]).toBe('No');
    expect(conflict.screeningAnswerMeta[saved.question]?.alternatives).toHaveLength(1);
    expect(conflict.screeningAnswerMeta[saved.question]?.alternatives?.[0].answer).toBe('Only occasionally');

    // Sensitive entries (PAN, Aadhaar, OTP, password) must never be saved.
    const pan = await service.saveScreeningAnswer({
      question: 'Enter your ID',
      answer: 'ABCDE1234F',
      source: 'naukri-manual',
    });
    expect(pan.skippedSensitive).toBe(true);
    const aadhaar = await service.saveScreeningAnswer({
      question: 'Identification',
      answer: '1234 5678 9012',
      source: 'naukri-manual',
    });
    expect(aadhaar.skippedSensitive).toBe(true);
    const otp = await service.saveScreeningAnswer({
      question: 'Enter OTP sent to mobile',
      answer: '482910',
      source: 'naukri-manual',
    });
    expect(otp.skippedSensitive).toBe(true);
    const candidate = await service.getCandidate();
    expect(Object.keys(candidate.screeningAnswers)).toEqual([saved.question]);
  });
});
