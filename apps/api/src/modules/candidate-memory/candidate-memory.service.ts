import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ImportResumeDto,
  ImportScreeningAnswersDto,
  SaveScreeningAnswerDto,
  UpdateCandidateMemoryDto,
  VerifyCandidateFactsDto,
} from './candidate-memory.dto';
import { CandidateMemoryEntity } from './candidate-memory.entity';
import {
  extractResumeTextFromBuffer,
  resolveStoredResumePath,
  saveUploadedResume,
  validateResumeFile,
} from './resume-storage.util';
import {
  canonicalQuestion,
  isSensitiveScreeningEntry,
  resolveQuestionBatch,
  upsertScreeningAnswer,
  type FullTextHit,
} from './screening-answer.engine';

type JsonObject = Record<string, unknown>;

export type UploadedResumeFile = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
};

@Injectable()
export class CandidateMemoryService {
  constructor(
    @InjectRepository(CandidateMemoryEntity)
    private readonly candidateMemoryRepository: Repository<CandidateMemoryEntity>,
  ) {}

  async getCandidate() {
    const candidate = await this.ensureCandidate();
    return this.toResponse(candidate);
  }

  async resolveResumePathForCandidate(
    overrideResumeFileId?: string | null,
  ): Promise<{ resumeFileId: string; filePath: string } | null> {
    const candidate = await this.ensureCandidate();
    const fileId = (overrideResumeFileId ?? candidate.resumeFileId ?? '').trim();
    if (!fileId) {
      return null;
    }

    const filePath = resolveStoredResumePath(fileId);
    if (!filePath) {
      throw new BadRequestException(
        `Resume file "${fileId}" could not be found in storage. Please upload your resume again.`,
      );
    }

    return { resumeFileId: fileId, filePath };
  }

  async updateCandidate(dto: UpdateCandidateMemoryDto) {
    const candidate = await this.ensureCandidate();

    if ('fullName' in dto) candidate.fullName = cleanNullableText(dto.fullName);
    if ('email' in dto) candidate.email = cleanNullableText(dto.email);
    if ('phone' in dto) candidate.phone = cleanNullableText(dto.phone);
    if ('linkedinUrl' in dto) {
      candidate.linkedinUrl = cleanNullableText(dto.linkedinUrl);
    }
    if ('githubUrl' in dto) {
      candidate.githubUrl = cleanNullableText(dto.githubUrl);
    }
    if ('portfolioUrl' in dto) {
      candidate.portfolioUrl = cleanNullableText(dto.portfolioUrl);
    }
    if ('location' in dto) candidate.location = cleanNullableText(dto.location);
    if ('dateOfBirth' in dto) {
      candidate.dateOfBirth = cleanNullableText(dto.dateOfBirth);
    }
    if ('currentCompany' in dto) {
      candidate.currentCompany = cleanNullableText(dto.currentCompany);
    }
    if ('currentDesignation' in dto) {
      candidate.currentDesignation = cleanNullableText(dto.currentDesignation);
    }
    if ('totalExperienceMonths' in dto) {
      candidate.totalExperienceMonths =
        dto.totalExperienceMonths == null ? null : dto.totalExperienceMonths;
    }
    if ('noticePeriodDays' in dto) {
      candidate.noticePeriodDays =
        dto.noticePeriodDays == null ? null : dto.noticePeriodDays;
    }
    if ('currentCTC' in dto) {
      candidate.currentCTC = dto.currentCTC == null ? null : dto.currentCTC;
    }
    if ('expectedCTC' in dto) {
      candidate.expectedCTC = dto.expectedCTC == null ? null : dto.expectedCTC;
    }
    if ('professionalSummary' in dto) {
      candidate.professionalSummary = cleanNullableText(dto.professionalSummary);
    }
    if ('resumeFileId' in dto) {
      candidate.resumeFileId = cleanNullableText(dto.resumeFileId);
      if (!candidate.resumeFileId) {
        candidate.resumePath = null;
      }
    }
    if ('resumeText' in dto) {
      candidate.resumeText = cleanNullableText(dto.resumeText);
    }
    if ('resumeVersion' in dto) {
      candidate.resumeVersion = cleanNullableText(dto.resumeVersion);
    }

    if (dto.preferredLocations !== undefined) {
      candidate.preferredLocations = normalizeStringList(dto.preferredLocations);
    }
    if (dto.preferredRoles !== undefined) {
      candidate.preferredRoles = normalizeStringList(dto.preferredRoles);
    }
    if (dto.backendSkills !== undefined) {
      candidate.backendSkills = normalizeStringList(dto.backendSkills);
    }
    if (dto.frontendSkills !== undefined) {
      candidate.frontendSkills = normalizeStringList(dto.frontendSkills);
    }
    if (dto.databaseSkills !== undefined) {
      candidate.databaseSkills = normalizeStringList(dto.databaseSkills);
    }
    if (dto.cloudSkills !== undefined) {
      candidate.cloudSkills = normalizeStringList(dto.cloudSkills);
    }
    if (dto.devopsSkills !== undefined) {
      candidate.devopsSkills = normalizeStringList(dto.devopsSkills);
    }
    if (dto.aiSkills !== undefined) {
      candidate.aiSkills = normalizeStringList(dto.aiSkills);
    }
    if (dto.softSkills !== undefined) {
      candidate.softSkills = normalizeStringList(dto.softSkills);
    }
    if (dto.workHistory !== undefined) {
      candidate.workHistory = normalizeObjectList(dto.workHistory);
    }
    if (dto.education !== undefined) {
      candidate.education = normalizeObjectList(dto.education);
    }
    if (dto.achievements !== undefined) {
      candidate.achievements = normalizeObjectList(dto.achievements);
    }
    if (dto.allowRemote !== undefined) candidate.allowRemote = dto.allowRemote;
    if (dto.allowHybrid !== undefined) candidate.allowHybrid = dto.allowHybrid;
    if (dto.allowRelocation !== undefined) {
      candidate.allowRelocation = dto.allowRelocation;
    }
    if (dto.autoGenerateCoverLetter !== undefined) {
      candidate.autoGenerateCoverLetter = dto.autoGenerateCoverLetter;
    }
    if (dto.autoGenerateRecruiterMessage !== undefined) {
      candidate.autoGenerateRecruiterMessage = dto.autoGenerateRecruiterMessage;
    }

    if (
      dto.fullName ||
      dto.email ||
      dto.phone ||
      dto.location ||
      dto.currentCompany ||
      dto.currentDesignation
    ) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        profileVerified: true,
      };
    }
    if (dto.currentCTC != null || dto.expectedCTC != null) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        compensationVerified: true,
      };
    }
    if (dto.noticePeriodDays != null) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        noticeVerified: true,
      };
    }
    if (dto.totalExperienceMonths != null) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        experienceVerified: true,
      };
    }
    if (dto.allowRelocation != null) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        relocationVerified: true,
      };
    }
    if (dto.resumeText || dto.resumeVersion) {
      candidate.factProvenance = {
        ...(candidate.factProvenance ?? {}),
        resumeSource: 'user',
        resumeVerified: true,
      };
    }

    if (dto.screeningAnswers !== undefined) {
      const normalizedBank = normalizeAnswerBank(dto.screeningAnswers);
      const prevBank = candidate.screeningAnswers ?? {};
      const prevMeta = candidate.screeningAnswerMeta ?? {};
      const nextMeta: CandidateMemoryEntity['screeningAnswerMeta'] = {};
      const now = new Date().toISOString();

      for (const [key, value] of Object.entries(normalizedBank)) {
        if (!value) {
          continue;
        }
        const changed = prevBank[key] !== value;
        if (changed || !prevMeta[key]) {
          nextMeta[key] = {
            source: 'user',
            verified: true,
            updatedAt: now,
          };
        } else {
          nextMeta[key] = prevMeta[key];
        }
      }

      candidate.screeningAnswers = normalizedBank;
      candidate.screeningAnswerMeta = nextMeta;
    }

    const saved = await this.candidateMemoryRepository.save(candidate);
    return this.toResponse(saved);
  }

  async importResume(
    dto: ImportResumeDto = {},
    file?: UploadedResumeFile,
  ) {
    const candidate = await this.ensureCandidate();

    let extractedText = '';
    let storedFile: { resumeFileId: string; filePath: string; originalName: string } | null = null;

    if (file) {
      const validated = validateResumeFile(file);
      storedFile = saveUploadedResume({
        originalname: validated.originalName,
        buffer: validated.buffer,
      });

      try {
        const extracted = await extractResumeTextFromBuffer(
          validated.buffer,
          validated.extension,
        );
        if (extracted.isScannedOrEmpty) {
          candidate.resumeFileId = storedFile.resumeFileId;
          candidate.resumePath = storedFile.filePath;
          candidate.resumeVersion =
            dto.resumeVersion?.trim() || storedFile.originalName;
          candidate.factProvenance = {
            ...(candidate.factProvenance ?? {}),
            resumeSource: 'import',
            resumeVerified: false,
          };
          const savedIncomplete =
            await this.candidateMemoryRepository.save(candidate);
          return {
            ...this.toResponse(savedIncomplete),
            importStatus: 'incomplete' as const,
            importWarning:
              'Resume file was saved, but no extractable text was found (it may be a scanned or image-only PDF). Paste text or upload a text-based PDF/TXT file.',
          };
        }
        extractedText = extracted.text;
      } catch (error) {
        candidate.resumeFileId = storedFile.resumeFileId;
        candidate.resumePath = storedFile.filePath;
        candidate.resumeVersion =
          dto.resumeVersion?.trim() || storedFile.originalName;
        candidate.factProvenance = {
          ...(candidate.factProvenance ?? {}),
          resumeSource: 'import',
          resumeVerified: false,
        };
        await this.candidateMemoryRepository.save(candidate);
        throw new BadRequestException(
          `Failed to extract text from uploaded resume: ${
            error instanceof Error ? error.message : 'unreadable file'
          }. No fallback resume was loaded.`,
        );
      }
    } else if (dto.resumeText?.trim()) {
      extractedText = dto.resumeText.trim();
    } else {
      throw new BadRequestException(
        'Provide a resume file (.pdf or .txt) or non-empty resumeText to import.',
      );
    }

    const imported = extractFromResume(extractedText);

    // Never overwrite manually entered facts; only populate empty fields.
    if (!candidate.professionalSummary && imported.professionalSummary) {
      candidate.professionalSummary = imported.professionalSummary;
    }
    if (!candidate.backendSkills?.length && imported.backendSkills.length) {
      candidate.backendSkills = imported.backendSkills;
    }
    if (!candidate.frontendSkills?.length && imported.frontendSkills.length) {
      candidate.frontendSkills = imported.frontendSkills;
    }
    if (!candidate.databaseSkills?.length && imported.databaseSkills.length) {
      candidate.databaseSkills = imported.databaseSkills;
    }
    if (!candidate.cloudSkills?.length && imported.cloudSkills.length) {
      candidate.cloudSkills = imported.cloudSkills;
    }
    if (!candidate.devopsSkills?.length && imported.devopsSkills.length) {
      candidate.devopsSkills = imported.devopsSkills;
    }
    if (!candidate.aiSkills?.length && imported.aiSkills.length) {
      candidate.aiSkills = imported.aiSkills;
    }
    if (!candidate.achievements?.length && imported.achievements.length) {
      candidate.achievements = imported.achievements;
    }

    candidate.resumeText = extractedText;
    if (storedFile) {
      candidate.resumeFileId = storedFile.resumeFileId;
      candidate.resumePath = storedFile.filePath;
    }
    candidate.resumeVersion =
      dto.resumeVersion?.trim() ||
      storedFile?.originalName ||
      `resume-import-${new Date().toISOString().slice(0, 10)}`;

    candidate.factProvenance = {
      ...(candidate.factProvenance ?? {}),
      resumeSource: 'import',
      resumeVerified: false,
    };

    const saved = await this.candidateMemoryRepository.save(candidate);
    return {
      ...this.toResponse(saved),
      importStatus: 'completed' as const,
      importWarning: null,
    };
  }

  async verifyFacts(dto: VerifyCandidateFactsDto) {
    const candidate = await this.ensureCandidate();
    const provenance = { ...(candidate.factProvenance ?? {}) };

    for (const section of dto.sections ?? []) {
      if (section === 'profile') provenance.profileVerified = true;
      if (section === 'compensation') provenance.compensationVerified = true;
      if (section === 'notice') provenance.noticeVerified = true;
      if (section === 'experience') provenance.experienceVerified = true;
      if (section === 'relocation') provenance.relocationVerified = true;
      if (section === 'resume') provenance.resumeVerified = true;
    }
    candidate.factProvenance = provenance;

    if (dto.screeningKeys?.length) {
      const meta = { ...(candidate.screeningAnswerMeta ?? {}) };
      const now = new Date().toISOString();
      for (const key of dto.screeningKeys) {
        if (key in (candidate.screeningAnswers ?? {})) {
          meta[key] = {
            source: 'user',
            verified: true,
            updatedAt: now,
          };
        }
      }
      candidate.screeningAnswerMeta = meta;
    }

    const saved = await this.candidateMemoryRepository.save(candidate);
    return this.toResponse(saved);
  }

  async deleteScreeningAnswer(question: string) {
    const candidate = await this.ensureCandidate();
    const key = normalizeQuestion(question);
    const nextBank = { ...(candidate.screeningAnswers ?? {}) };
    const nextMeta = { ...(candidate.screeningAnswerMeta ?? {}) };
    delete nextBank[key];
    delete nextMeta[key];
    candidate.screeningAnswers = nextBank;
    candidate.screeningAnswerMeta = nextMeta;
    const saved = await this.candidateMemoryRepository.save(candidate);
    return this.toResponse(saved);
  }

  async getScreeningAnswer(question: string) {
    const [resolved] = await this.resolveQuestions([question]);
    return resolved?.answer ?? null;
  }

  async resolveQuestions(questions: string[]) {
    const candidate = await this.ensureCandidate();
    const fullTextHits: Record<string, FullTextHit[]> = {};
    const semanticAvailable = await this.hasPgVector();
    if (candidate.id) {
      const hits = await this.searchScreeningFullText(questions, candidate.id);
      for (const hit of hits) {
        const bucket = fullTextHits[hit.question] ?? [];
        bucket.push({ key: hit.key, answer: hit.answer, rank: hit.rank });
        fullTextHits[hit.question] = bucket;
      }
    }
    return resolveQuestionBatch(
      questions,
      {
        ...candidate,
        screeningAnswers: candidate.screeningAnswers ?? {},
        screeningAnswerMeta: candidate.screeningAnswerMeta ?? {},
        factProvenance: candidate.factProvenance ?? {},
      },
      { fullTextHits, semanticAvailable },
    );
  }

  async saveScreeningAnswer(dto: SaveScreeningAnswerDto) {
    const candidate = await this.ensureCandidate();
    if (isSensitiveScreeningEntry(dto.question, dto.answer)) {
      return {
        question: dto.question.trim(),
        answer: '',
        conflict: false,
        skippedSensitive: true,
        screeningAnswers: candidate.screeningAnswers ?? {},
        screeningAnswerMeta: candidate.screeningAnswerMeta ?? {},
      };
    }

    const savedState = upsertScreeningAnswer(
      candidate.screeningAnswers ?? {},
      candidate.screeningAnswerMeta ?? {},
      dto.question,
      dto.answer,
      {
        overwrite: dto.overwrite === true,
        source: dto.source ?? 'user',
        context: dto.context,
      },
    );
    if (savedState.conflict) {
      candidate.screeningAnswerMeta = savedState.meta;
      const savedConflict = await this.candidateMemoryRepository.save(candidate);
      return {
        question: savedState.key,
        answer: savedState.conflict.existing,
        conflict: true,
        flaggedAlternative: true,
        existingAnswer: savedState.conflict.existing,
        screeningAnswers: savedConflict.screeningAnswers ?? {},
        screeningAnswerMeta: savedConflict.screeningAnswerMeta ?? {},
      };
    }

    candidate.screeningAnswers = savedState.bank;
    candidate.screeningAnswerMeta = savedState.meta;
    const saved = await this.candidateMemoryRepository.save(candidate);

    return {
      question: savedState.key,
      answer: saved.screeningAnswers[savedState.key],
      conflict: false,
      screeningAnswers: saved.screeningAnswers,
      screeningAnswerMeta: saved.screeningAnswerMeta,
    };
  }

  async importScreeningAnswers(dto: ImportScreeningAnswersDto) {
    const candidate = await this.ensureCandidate();
    let bank = { ...(candidate.screeningAnswers ?? {}) };
    let meta = { ...(candidate.screeningAnswerMeta ?? {}) };

    let added = 0;
    let updated = 0;
    const skipped: Array<{ question: string; reason: string }> = [];

    for (const item of dto.screeningAnswers) {
      const question = item.question.trim();
      const answer = item.answer.trim();

      if (!question) {
        skipped.push({ question, reason: 'Empty question' });
        continue;
      }
      if (!answer) {
        skipped.push({ question, reason: 'Empty answer' });
        continue;
      }
      if (/<[^<>]+>/.test(answer)) {
        skipped.push({ question, reason: 'Answer contains placeholder' });
        continue;
      }

      const targetCanonical = canonicalQuestion(question).canonical;
      const existingKey =
        Object.keys(bank).find(
          (key) => canonicalQuestion(key).canonical === targetCanonical,
        ) ?? null;

      if (
        existingKey &&
        bank[existingKey] === answer &&
        meta[existingKey]?.verified === true
      ) {
        continue;
      }

      const savedState = upsertScreeningAnswer(bank, meta, question, answer, {
        overwrite: true,
        source: 'user',
      });
      bank = savedState.bank;
      meta = savedState.meta;

      if (existingKey) {
        updated += 1;
      } else {
        added += 1;
      }
    }

    if (added > 0 || updated > 0) {
      candidate.screeningAnswers = bank;
      candidate.screeningAnswerMeta = meta;
      await this.candidateMemoryRepository.save(candidate);
    }

    return { added, updated, skipped };
  }

  async getSkillSummary() {
    const candidate = await this.ensureCandidate();
    const buckets = [
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
      ...(candidate.cloudSkills ?? []),
      ...(candidate.devopsSkills ?? []),
      ...(candidate.aiSkills ?? []),
      ...(candidate.softSkills ?? []),
    ];

    return {
      backend: candidate.backendSkills ?? [],
      frontend: candidate.frontendSkills ?? [],
      database: candidate.databaseSkills ?? [],
      cloud: candidate.cloudSkills ?? [],
      devops: candidate.devopsSkills ?? [],
      ai: candidate.aiSkills ?? [],
      soft: candidate.softSkills ?? [],
      allSkills: [...new Set(buckets)],
    };
  }

  async getProfessionalSummary() {
    const candidate = await this.ensureCandidate();
    return candidate.professionalSummary ?? '';
  }

  private async hasPgVector() {
    try {
      const rows = (await this.candidateMemoryRepository.query(
        `SELECT 1 FROM pg_extension WHERE extname = 'vector' LIMIT 1`,
      )) as unknown[];
      return rows.length > 0;
    } catch {
      return false;
    }
  }

  private async searchScreeningFullText(
    questions: string[],
    candidateId: string,
  ) {
    const usable = questions.map((question) => question.trim()).filter(Boolean);
    if (!usable.length) {
      return [] as Array<{
        question: string;
        key: string;
        answer: string;
        rank: number;
      }>;
    }
    try {
      return (await this.candidateMemoryRepository.query(
        `SELECT q.question, e.key, e.value AS answer,
                ts_rank(to_tsvector('simple', e.key), plainto_tsquery('simple', q.question)) AS rank
         FROM unnest($1::text[]) AS q(question)
         JOIN candidate_memory memory ON memory.id = $2
         CROSS JOIN LATERAL jsonb_each_text(COALESCE(memory."screeningAnswers", '{}'::jsonb)) AS e(key, value)
         WHERE to_tsvector('simple', e.key) @@ plainto_tsquery('simple', q.question)
         ORDER BY rank DESC
         LIMIT 50`,
        [usable, candidateId],
      )) as Array<{
        question: string;
        key: string;
        answer: string;
        rank: number;
      }>;
    } catch {
      return [] as Array<{
        question: string;
        key: string;
        answer: string;
        rank: number;
      }>;
    }
  }

  private async ensureCandidate() {
    const existing = await this.candidateMemoryRepository
      .find({
        order: { createdAt: 'ASC' },
        take: 1,
      })
      .then((rows) => rows[0] ?? null);

    if (existing) {
      existing.screeningAnswerMeta = existing.screeningAnswerMeta ?? {};
      existing.factProvenance = existing.factProvenance ?? {};
      return existing;
    }

    const emptyRecord = this.candidateMemoryRepository.create({
      fullName: null,
      email: null,
      phone: null,
      linkedinUrl: null,
      githubUrl: null,
      portfolioUrl: null,
      location: null,
      dateOfBirth: null,
      currentCompany: null,
      currentDesignation: null,
      totalExperienceMonths: null,
      noticePeriodDays: null,
      currentCTC: null,
      expectedCTC: null,
      preferredLocations: [],
      preferredRoles: [],
      professionalSummary: null,
      backendSkills: [],
      frontendSkills: [],
      databaseSkills: [],
      cloudSkills: [],
      devopsSkills: [],
      aiSkills: [],
      softSkills: [],
      workHistory: [],
      education: [],
      achievements: [],
      resumeFileId: null,
      resumePath: null,
      resumeText: null,
      resumeVersion: null,
      screeningAnswers: {},
      screeningAnswerMeta: {},
      factProvenance: {
        seeded: false,
        profileVerified: false,
        compensationVerified: false,
        noticeVerified: false,
        experienceVerified: false,
        relocationVerified: false,
        resumeSource: null,
        resumeVerified: false,
      },
      allowRemote: true,
      allowHybrid: true,
      allowRelocation: true,
      autoGenerateCoverLetter: true,
      autoGenerateRecruiterMessage: true,
    });
    return this.candidateMemoryRepository.save(emptyRecord);
  }

  private toResponse(candidate: CandidateMemoryEntity) {
    return {
      id: candidate.id,
      fullName: candidate.fullName ?? null,
      email: candidate.email ?? null,
      phone: candidate.phone ?? null,
      linkedinUrl: candidate.linkedinUrl ?? null,
      githubUrl: candidate.githubUrl ?? null,
      portfolioUrl: candidate.portfolioUrl ?? null,
      location: candidate.location ?? null,
      dateOfBirth: candidate.dateOfBirth ?? null,
      currentCompany: candidate.currentCompany ?? null,
      currentDesignation: candidate.currentDesignation ?? null,
      totalExperienceMonths: candidate.totalExperienceMonths ?? null,
      noticePeriodDays: candidate.noticePeriodDays ?? null,
      currentCTC: candidate.currentCTC ?? null,
      expectedCTC: candidate.expectedCTC ?? null,
      preferredLocations: candidate.preferredLocations ?? [],
      preferredRoles: candidate.preferredRoles ?? [],
      professionalSummary: candidate.professionalSummary ?? null,
      backendSkills: candidate.backendSkills ?? [],
      frontendSkills: candidate.frontendSkills ?? [],
      databaseSkills: candidate.databaseSkills ?? [],
      cloudSkills: candidate.cloudSkills ?? [],
      devopsSkills: candidate.devopsSkills ?? [],
      aiSkills: candidate.aiSkills ?? [],
      softSkills: candidate.softSkills ?? [],
      workHistory: candidate.workHistory ?? [],
      education: candidate.education ?? [],
      achievements: candidate.achievements ?? [],
      resumeFileId: candidate.resumeFileId ?? null,
      resumeText: candidate.resumeText ?? null,
      resumeVersion: candidate.resumeVersion ?? null,
      screeningAnswers: candidate.screeningAnswers ?? {},
      screeningAnswerMeta: candidate.screeningAnswerMeta ?? {},
      factProvenance: candidate.factProvenance ?? {},
      allowRemote: candidate.allowRemote,
      allowHybrid: candidate.allowHybrid,
      allowRelocation: candidate.allowRelocation,
      autoGenerateCoverLetter: candidate.autoGenerateCoverLetter,
      autoGenerateRecruiterMessage: candidate.autoGenerateRecruiterMessage,
      createdAt: candidate.createdAt?.toISOString() ?? null,
      updatedAt: candidate.updatedAt?.toISOString() ?? null,
    };
  }
}

function normalizeStringList(values?: string[] | null) {
  if (!values) {
    return [] as string[];
  }

  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function normalizeObjectList(values?: JsonObject[] | null) {
  if (!values || !Array.isArray(values)) {
    return [] as JsonObject[];
  }

  return values.filter(
    (value) =>
      value && typeof value === 'object' && Object.keys(value).length > 0,
  );
}

function normalizeAnswerBank(values?: Record<string, string> | null) {
  if (!values || typeof values !== 'object') {
    return {} as Record<string, string>;
  }

  const answerBank: Record<string, string> = {};
  for (const [question, answer] of Object.entries(values)) {
    const key = normalizeQuestion(question);
    if (!key) {
      continue;
    }

    answerBank[key] = String(answer ?? '').trim();
  }

  return answerBank;
}

function normalizeQuestion(value: string) {
  return value.trim();
}

function cleanNullableText(value?: string | null): string | null {
  if (value == null) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractFromResume(resumeText: string) {
  const normalized = resumeText.replace(/\r\n/g, '\n');

  const summary = readSection(normalized, 'SUMMARY', 'PROFESSIONAL EXPERIENCE');
  const skills = readSection(normalized, 'SKILLS', 'EDUCATION');
  const experience = readSection(
    normalized,
    'PROFESSIONAL EXPERIENCE',
    'SKILLS',
  );

  const achievements = (experience || '')
    .split('\n')
    .map((line) => line.replace(/^[-*\u2022\s]+/, '').trim())
    .filter((line) => /\d/.test(line));

  const backend = extractSkillBucket(skills, 'Backend');
  const frontend = extractSkillBucket(skills, 'Frontend');
  const dataSystems = extractSkillBucket(skills, 'Data & Systems');
  const devopsAi = extractSkillBucket(skills, 'DevOps & AI');

  const databaseSkills = dataSystems.filter((skill) =>
    ['PostgreSQL', 'MongoDB', 'Elasticsearch', 'MySQL', 'Redis'].includes(skill),
  );
  const devopsSkills = devopsAi.filter((skill) =>
    ['Docker', 'Kubernetes', 'CI/CD', 'Linux', 'Terraform'].includes(skill),
  );
  const aiSkills = devopsAi.filter((skill) =>
    ['OpenAI', 'HuggingFace', 'RAG', 'PyTorch', 'LangChain'].includes(skill),
  );

  return {
    professionalSummary: summary || undefined,
    backendSkills: backend,
    frontendSkills: frontend,
    databaseSkills,
    cloudSkills: devopsAi.filter((skill) =>
      ['AWS', 'Azure', 'GCP', 'Cloud'].includes(skill),
    ),
    devopsSkills,
    aiSkills,
    achievements: achievements.length
      ? achievements.map((value) => ({ highlight: value }))
      : [],
  };
}

function readSection(input: string, start: string, end?: string) {
  const startIndex = input.indexOf(start);
  if (startIndex === -1) {
    return '';
  }

  const bodyStart = startIndex + start.length;
  const endIndex = end ? input.indexOf(end, bodyStart) : -1;
  const section =
    endIndex >= 0 ? input.slice(bodyStart, endIndex) : input.slice(bodyStart);
  return section
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
    .trim();
}

function extractSkillBucket(skillsSection: string, bucket: string) {
  if (!skillsSection) {
    return [] as string[];
  }

  const matcher = new RegExp(`${bucket}\\s*:\\s*([^\\n]+)`, 'i');
  const matched = skillsSection.match(matcher);
  if (!matched?.[1]) {
    return [] as string[];
  }

  return matched[1]
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}
