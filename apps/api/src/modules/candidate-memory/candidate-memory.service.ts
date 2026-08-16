import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { existsSync, readFileSync } from 'fs';
import { isAbsolute, join, resolve } from 'path';
import { Repository } from 'typeorm';
import {
  ImportResumeDto,
  SaveScreeningAnswerDto,
  UpdateCandidateMemoryDto,
} from './candidate-memory.dto';
import { CandidateMemoryEntity } from './candidate-memory.entity';

type JsonObject = Record<string, unknown>;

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

  async updateCandidate(dto: UpdateCandidateMemoryDto) {
    const candidate = await this.ensureCandidate();

    Object.assign(candidate, {
      ...dto,
      preferredLocations: normalizeStringList(
        dto.preferredLocations ?? candidate.preferredLocations,
      ),
      preferredRoles: normalizeStringList(
        dto.preferredRoles ?? candidate.preferredRoles,
      ),
      backendSkills: normalizeStringList(
        dto.backendSkills ?? candidate.backendSkills,
      ),
      frontendSkills: normalizeStringList(
        dto.frontendSkills ?? candidate.frontendSkills,
      ),
      databaseSkills: normalizeStringList(
        dto.databaseSkills ?? candidate.databaseSkills,
      ),
      cloudSkills: normalizeStringList(
        dto.cloudSkills ?? candidate.cloudSkills,
      ),
      devopsSkills: normalizeStringList(
        dto.devopsSkills ?? candidate.devopsSkills,
      ),
      aiSkills: normalizeStringList(dto.aiSkills ?? candidate.aiSkills),
      softSkills: normalizeStringList(dto.softSkills ?? candidate.softSkills),
      workHistory: normalizeObjectList(
        dto.workHistory ?? candidate.workHistory,
      ),
      education: normalizeObjectList(dto.education ?? candidate.education),
      achievements: normalizeObjectList(
        dto.achievements ?? candidate.achievements,
      ),
      screeningAnswers: normalizeAnswerBank(
        dto.screeningAnswers ?? candidate.screeningAnswers,
      ),
      resumeText: cleanNullableText(dto.resumeText ?? candidate.resumeText),
      resumeVersion: cleanNullableText(
        dto.resumeVersion ?? candidate.resumeVersion,
      ),
      resumeFileId: cleanNullableText(
        dto.resumeFileId ?? candidate.resumeFileId,
      ),
      resumePath: cleanNullableText(dto.resumePath ?? candidate.resumePath),
      professionalSummary: cleanNullableText(
        dto.professionalSummary ?? candidate.professionalSummary,
      ),
    });

    const saved = await this.candidateMemoryRepository.save(candidate);
    return this.toResponse(saved);
  }

  async importResume(dto: ImportResumeDto = {}) {
    const candidate = await this.ensureCandidate();
    const resumePath =
      cleanNullableText(dto.resumePath) ||
      cleanNullableText(candidate.resumePath) ||
      DEFAULT_RESUME_PATH;

    const resumeText =
      dto.resumeText?.trim() ||
      readResumeTextFromPath(resumePath) ||
      CURRENT_RESUME_TEXT;

    const imported = extractFromResume(resumeText);

    Object.assign(candidate, {
      ...imported,
      resumeText,
      resumePath,
      resumeVersion:
        dto.resumeVersion?.trim() ||
        `resume-import-${new Date().toISOString().slice(0, 10)}`,
      screeningAnswers: mergeScreeningAnswers(
        candidate.screeningAnswers ?? {},
        imported.screeningAnswers ?? {},
      ),
    });

    const saved = await this.candidateMemoryRepository.save(candidate);
    return this.toResponse(saved);
  }

  async getScreeningAnswer(question: string) {
    const candidate = await this.ensureCandidate();
    const key = normalizeQuestion(question);
    return candidate.screeningAnswers?.[key] ?? null;
  }

  async saveScreeningAnswer(dto: SaveScreeningAnswerDto) {
    const candidate = await this.ensureCandidate();
    const key = normalizeQuestion(dto.question);
    const answer = dto.answer.trim();

    candidate.screeningAnswers = {
      ...(candidate.screeningAnswers ?? {}),
      [key]: answer,
    };

    const saved = await this.candidateMemoryRepository.save(candidate);

    return {
      question: key,
      answer: saved.screeningAnswers[key],
      screeningAnswers: saved.screeningAnswers,
    };
  }

  async getSkillSummary() {
    const candidate = await this.ensureCandidate();
    const buckets = [
      ...candidate.backendSkills,
      ...candidate.frontendSkills,
      ...candidate.databaseSkills,
      ...candidate.cloudSkills,
      ...candidate.devopsSkills,
      ...candidate.aiSkills,
      ...candidate.softSkills,
    ];

    return {
      backend: candidate.backendSkills,
      frontend: candidate.frontendSkills,
      database: candidate.databaseSkills,
      cloud: candidate.cloudSkills,
      devops: candidate.devopsSkills,
      ai: candidate.aiSkills,
      soft: candidate.softSkills,
      allSkills: [...new Set(buckets)],
    };
  }

  async getProfessionalSummary() {
    const candidate = await this.ensureCandidate();
    return candidate.professionalSummary ?? '';
  }

  private async ensureCandidate() {
    const existing = await this.candidateMemoryRepository
      .find({
        order: { createdAt: 'ASC' },
        take: 1,
      })
      .then((rows) => rows[0] ?? null);

    if (existing) {
      let dirty = false;
      if (!existing.resumePath?.trim()) {
        existing.resumePath = DEFAULT_RESUME_PATH;
        dirty = true;
      }
      if (!existing.resumeText?.trim()) {
        existing.resumeText = CURRENT_RESUME_TEXT;
        dirty = true;
      }
      const mergedScreening = mergeScreeningAnswers(
        existing.screeningAnswers ?? {},
        {},
      );
      if (
        JSON.stringify(mergedScreening) !==
        JSON.stringify(existing.screeningAnswers ?? {})
      ) {
        existing.screeningAnswers = mergedScreening;
        dirty = true;
      }
      if (
        !Array.isArray(existing.workHistory) ||
        existing.workHistory.length === 0
      ) {
        existing.workHistory = DEFAULT_CANDIDATE_MEMORY.workHistory ?? [];
        dirty = true;
      }
      if (existing.noticePeriodDays == null) {
        existing.noticePeriodDays = 30;
        dirty = true;
      }
      if (existing.currentCTC == null) {
        existing.currentCTC = 14.5;
        dirty = true;
      }
      if (existing.expectedCTC == null) {
        existing.expectedCTC = 28;
        dirty = true;
      }
      if (dirty) {
        return this.candidateMemoryRepository.save(existing);
      }
      return existing;
    }

    const seed = this.candidateMemoryRepository.create(
      DEFAULT_CANDIDATE_MEMORY,
    );
    return this.candidateMemoryRepository.save(seed);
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
      resumePath: candidate.resumePath ?? null,
      resumeText: candidate.resumeText ?? null,
      resumeVersion: candidate.resumeVersion ?? null,
      screeningAnswers: candidate.screeningAnswers ?? {},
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

function cleanNullableText(value?: string | null) {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const DEFAULT_RESUME_PATH = 'docs/Shubham_Suryawanshi_Resume.pdf';

/**
 * Prefer existing non-empty answers; never overwrite a filled answer with "".
 * Empty existing values do not wipe non-empty defaults.
 */
function mergeScreeningAnswers(
  existing: Record<string, string>,
  imported: Record<string, string>,
): Record<string, string> {
  const merged: Record<string, string> = { ...DEFAULT_SCREENING_ANSWERS };

  for (const [key, value] of Object.entries(existing)) {
    const normalizedKey = normalizeQuestion(key);
    if (!normalizedKey) continue;
    const next = String(value ?? '').trim();
    if (next) {
      merged[normalizedKey] = next;
    } else if (!(normalizedKey in merged)) {
      merged[normalizedKey] = '';
    }
  }

  for (const [key, value] of Object.entries(imported)) {
    const normalizedKey = normalizeQuestion(key);
    if (!normalizedKey) continue;
    const next = String(value ?? '').trim();
    const prev = String(merged[normalizedKey] ?? '').trim();
    if (!prev && next) {
      merged[normalizedKey] = next;
    } else if (!(normalizedKey in merged)) {
      merged[normalizedKey] = next;
    }
  }

  return merged;
}

function resolveResumePath(resumePath: string): string {
  if (isAbsolute(resumePath)) {
    return resumePath;
  }
  return resolve(join(process.cwd(), resumePath));
}

/**
 * Read plain-text resumes from disk. PDF paths fall back to CURRENT_RESUME_TEXT
 * (no PDF parser dependency in this pass).
 */
function readResumeTextFromPath(resumePath: string): string | null {
  const lower = resumePath.toLowerCase();
  if (lower.endsWith('.pdf')) {
    return null;
  }
  try {
    const absolute = resolveResumePath(resumePath);
    if (!existsSync(absolute)) {
      return null;
    }
    const text = readFileSync(absolute, 'utf8').trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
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
    ['PostgreSQL', 'MongoDB', 'Elasticsearch'].includes(skill),
  );
  const devopsSkills = devopsAi.filter((skill) =>
    ['Docker', 'Kubernetes', 'CI/CD', 'Linux'].includes(skill),
  );
  const aiSkills = devopsAi.filter((skill) =>
    ['OpenAI', 'HuggingFace', 'RAG'].includes(skill),
  );

  return {
    ...DEFAULT_CANDIDATE_MEMORY,
    professionalSummary:
      summary || DEFAULT_CANDIDATE_MEMORY.professionalSummary,
    backendSkills: backend.length
      ? backend
      : DEFAULT_CANDIDATE_MEMORY.backendSkills,
    frontendSkills: frontend.length
      ? frontend
      : DEFAULT_CANDIDATE_MEMORY.frontendSkills,
    databaseSkills: databaseSkills.length
      ? databaseSkills
      : DEFAULT_CANDIDATE_MEMORY.databaseSkills,
    cloudSkills: devopsAi.filter((skill) =>
      ['AWS', 'Azure', 'GCP', 'Cloud'].includes(skill),
    ),
    devopsSkills: devopsSkills.length
      ? devopsSkills
      : DEFAULT_CANDIDATE_MEMORY.devopsSkills,
    aiSkills: aiSkills.length ? aiSkills : DEFAULT_CANDIDATE_MEMORY.aiSkills,
    softSkills: ['Ownership', 'Cross-team collaboration', 'Reliability'],
    // Structured work history / education stay authoritative for Assist Apply.
    workHistory: DEFAULT_CANDIDATE_MEMORY.workHistory,
    education: DEFAULT_CANDIDATE_MEMORY.education,
    achievements: achievements.length
      ? achievements.map((value) => ({ highlight: value }))
      : DEFAULT_CANDIDATE_MEMORY.achievements,
    resumePath: DEFAULT_RESUME_PATH,
    screeningAnswers: buildImportedScreeningAnswers(),
  };
}

function buildImportedScreeningAnswers(): Record<string, string> {
  return {
    ...DEFAULT_SCREENING_ANSWERS,
    'Docker experience': 'Yes — hands-on in production workflows.',
    'Kubernetes experience':
      'Yes — hands-on supporting deployments and scaling.',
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

const CURRENT_RESUME_TEXT = `SHUBHAM SURYAWANSHI
Senior Software Engineer
Pune, India | suryashubham52@gmail.com | +91 8793344560
linkedin.com/in/suryashubham52

SUMMARY
Senior Software Engineer with ~6 years of experience building backend systems, automation platforms, and data pipelines. Reduced manual effort by 60%+, improved system performance by up to 40%, and cut onboarding time by ~50%. Comfortable owning systems end-to-end and delivering reliable solutions across teams.

PROFESSIONAL EXPERIENCE
HEXAWARE TECHNOLOGIES, Pune, India
Senior Software Engineer, Dec 2023 - Present
- Built Meta Ops (CI Management) module, reducing manual BAU effort by 60%+ across multiple client environments
- Developed automation platform to onboard tenants into a multi-tenant system, reducing setup time by ~50%
- Built AI-based knowledge pipeline, reducing knowledge readiness from 2-3 days to <4 hours
- Improved API performance and DB queries, reducing response time by up to 40%
- Implemented monitoring for data pipelines, reducing troubleshooting effort by 60%+

RELIANCE NIPPON LIFE INSURANCE, Mumbai, India
Senior Software Engineer, Dec 2021 - Nov 2023
- Built PIVC liveness detection system, automating selfie verification and improving accuracy while reducing manual effort
- Developed video KYC platform for real-time verification with automated capture and secure data handling
- Built document verification system with DigiLocker integration, improving onboarding turnaround time
- Developed SQL -> MongoDB migration APIs, improving scalability and system performance
- Optimized backend services and dashboards, improving response time and enabling real-time business insights

LOGYANA SOLUTIONS, Pune, India
Senior Full Stack Developer, Sep 2019 - Sep 2021
- Led development of multiple applications across e-commerce, education, and internal tools
- Built subscription-based e-commerce platform handling daily and monthly workflows
- Developed online learning platform with video hosting and live sessions
- Built billing system with offline support and WhatsApp integration, improving operations

SKILLS
Backend: Node.js, TypeScript, NestJS, Express.js
Frontend: React.js, Next.js
Data & Systems: PostgreSQL, MongoDB, Elasticsearch, Microservices, System Design
DevOps & AI: Docker, Kubernetes, CI/CD, Linux, OpenAI, HuggingFace, RAG

EDUCATION
FERGUSSON COLLEGE (AUTONOMOUS), Pune, India
Bachelor of Science in Computer Science, 2017 - 2021`;

/** Common application questions — seeded from user profile answers. */
const DEFAULT_SCREENING_ANSWERS: Record<string, string> = {
  'Current CTC': '14.5 LPA',
  'Expected CTC': '28 LPA',
  'Notice Period': '30 days',
  'Serving notice?': 'No — not serving yet',
  'Last working day': '',
  'Immediate joiner?': 'No',
  'Reason for switch':
    'Looking for high-impact backend and platform engineering opportunities with stronger ownership.',
  'Willing to relocate?': 'Open to relocation for the right role',
  'Preferred location': 'Pune, Bangalore, Mumbai, Remote',
  'Hybrid/Remote preference': 'Open to remote and hybrid',
  'Open to contract?': 'No',
  'Highest education': 'Bachelor of Science in Computer Science',
  'Graduation year': '2021',
  'Total experience': '6',
  'AWS experience': '',
  'Docker experience': 'Yes — production',
  'Kubernetes experience': 'Yes — production',
  'Remote preference': 'Open to remote and hybrid roles',
  Relocation: 'Open to relocation for the right role',
  Visa: '',
  Passport: '',
  'Restrictive covenants': 'No',
  Litigation: 'No',
};

const DEFAULT_CANDIDATE_MEMORY: Partial<CandidateMemoryEntity> = {
  fullName: 'Shubham Suryawanshi',
  email: 'suryashubham52@gmail.com',
  phone: '+91 8793344560',
  linkedinUrl: 'https://linkedin.com/in/suryashubham52',
  githubUrl: undefined,
  portfolioUrl: undefined,
  location: 'Pune, India',
  currentCompany: 'Hexaware Technologies',
  currentDesignation: 'Senior Software Engineer',
  totalExperienceMonths: 72,
  noticePeriodDays: 30,
  currentCTC: 14.5,
  expectedCTC: 28,
  preferredLocations: ['Pune', 'Bangalore', 'Mumbai', 'Remote'],
  preferredRoles: [
    'Senior Software Engineer',
    'Backend Engineer',
    'Full Stack Developer',
  ],
  professionalSummary:
    'Senior Software Engineer with around 6 years of experience building backend systems, automation platforms, and data pipelines. Reduced manual effort by 60%+, improved system performance by up to 40%, and cut onboarding time by around 50%. Comfortable owning systems end-to-end and delivering reliable solutions across teams.',
  backendSkills: ['Node.js', 'TypeScript', 'NestJS', 'Express.js'],
  frontendSkills: ['React.js', 'Next.js'],
  databaseSkills: ['PostgreSQL', 'MongoDB', 'Elasticsearch'],
  cloudSkills: [],
  devopsSkills: ['Docker', 'Kubernetes', 'CI/CD', 'Linux'],
  aiSkills: ['OpenAI', 'HuggingFace', 'RAG'],
  softSkills: ['Ownership', 'Communication', 'Collaboration'],
  workHistory: [
    {
      company: 'Hexaware Technologies',
      location: 'Pune, India',
      designation: 'Senior Software Engineer',
      start: '2023-12',
      end: 'Present',
      highlights: [
        'Built Meta Ops (CI Management) module, reducing manual BAU effort by 60%+ across multiple client environments.',
        'Developed automation platform to onboard tenants into a multi-tenant system, reducing setup time by around 50%.',
        'Built AI-based knowledge pipeline, reducing knowledge readiness from 2-3 days to under 4 hours.',
      ],
    },
    {
      company: 'Reliance Nippon Life Insurance',
      location: 'Mumbai, India',
      designation: 'Senior Software Engineer',
      start: '2021-12',
      end: '2023-11',
      highlights: [
        'Built PIVC liveness detection and video KYC systems for real-time verification flows.',
        'Developed SQL to MongoDB migration APIs to improve scalability and system performance.',
      ],
    },
    {
      company: 'Logyana Solutions',
      location: 'Pune, India',
      designation: 'Senior Full Stack Developer',
      start: '2019-09',
      end: '2021-09',
      highlights: [
        'Led development of multiple applications across e-commerce, education, and internal tools.',
      ],
    },
  ],
  education: [
    {
      institution: 'Fergusson College (Autonomous)',
      degree: 'Bachelor of Science in Computer Science',
      start: '2017',
      end: '2021',
      location: 'Pune, India',
    },
  ],
  achievements: [
    {
      metric: '60%+',
      impact: 'Reduced manual BAU effort via Meta Ops CI management module.',
    },
    {
      metric: 'around 50%',
      impact:
        'Reduced tenant setup/onboarding time through automation platform.',
    },
    {
      metric: 'up to 40%',
      impact:
        'Improved API response time with database and backend optimizations.',
    },
  ],
  resumeFileId: undefined,
  resumePath: DEFAULT_RESUME_PATH,
  resumeText: CURRENT_RESUME_TEXT,
  resumeVersion: 'resume-initial-migration',
  screeningAnswers: { ...DEFAULT_SCREENING_ANSWERS },
  allowRemote: true,
  allowHybrid: true,
  allowRelocation: true,
  autoGenerateCoverLetter: true,
  autoGenerateRecruiterMessage: true,
};
