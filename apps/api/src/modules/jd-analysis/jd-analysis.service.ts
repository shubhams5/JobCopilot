import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Repository } from 'typeorm';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import {
  CreateJdAnalysisDto,
  JdAnalyzeResultDto,
  JdExtractResultDto,
} from './jd-analysis.dto';
import {
  JdAnalysisEntity,
  JdAnalysisKind,
  JdStructuredResult,
} from './jd-analysis.entity';
import { buildAnalyzePrompt, buildExtractPrompt } from './jd-analysis.prompts';

@Injectable()
export class JdAnalysisService {
  constructor(
    @InjectRepository(JdAnalysisEntity)
    private readonly jdAnalysesRepository: Repository<JdAnalysisEntity>,
    private readonly aiService: AiService,
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  async extract(dto: CreateJdAnalysisDto) {
    return this.run(dto, 'extract');
  }

  async analyze(dto: CreateJdAnalysisDto) {
    return this.run(dto, 'analyze');
  }

  async findOne(id: string) {
    const row = await this.jdAnalysesRepository.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException(`JD analysis ${id} not found`);
    }
    return this.toResponse(row);
  }

  private async run(dto: CreateJdAnalysisDto, kind: JdAnalysisKind) {
    const jobDescription = dto.jobDescription.trim();
    if (!jobDescription) {
      throw new BadRequestException('jobDescription must not be empty');
    }

    let prompt: string;
    if (kind === 'analyze') {
      const candidate = await this.candidateMemoryService.getCandidate();
      prompt = buildAnalyzePrompt({
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        jobDescription,
        source: dto.source,
        candidateContext: this.buildCandidateContext(candidate),
      });
    } else {
      prompt = buildExtractPrompt({
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        jobDescription,
        source: dto.source,
      });
    }

    const { text, provider } = await this.aiService.generateJson(
      prompt,
      'reasoning',
    );
    const structured = this.parseAndValidate(text, kind);
    const humanReadableSummary = buildHumanReadableSummary(structured, kind);

    const entity = this.jdAnalysesRepository.create({
      jobTitle: dto.jobTitle?.trim() || undefined,
      companyName: dto.companyName?.trim() || undefined,
      jobDescription,
      source: dto.source,
      kind,
      structured,
      humanReadableSummary,
      provider,
      fitScore: kind === 'analyze' ? structured.fitScore ?? null : null,
      recommendation:
        kind === 'analyze' ? structured.recommendation ?? null : null,
    });

    const saved = await this.jdAnalysesRepository.save(entity);
    return this.toResponse(saved);
  }

  private parseAndValidate(
    raw: string,
    kind: JdAnalysisKind,
  ): JdStructuredResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new BadGatewayException(
        'AI returned invalid JSON for JD analysis. Try again or switch AI_PROVIDER.',
      );
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadGatewayException(
        'AI returned a non-object JSON payload for JD analysis.',
      );
    }

    const normalized = normalizeStructured(parsed as Record<string, unknown>);
    const dtoClass =
      kind === 'analyze' ? JdAnalyzeResultDto : JdExtractResultDto;
    const instance = plainToInstance(dtoClass, normalized);
    const errors = validateSync(instance, {
      whitelist: true,
      forbidNonWhitelisted: false,
    });

    if (errors.length > 0) {
      const details = errors
        .flatMap((error) => Object.values(error.constraints ?? {}))
        .join('; ');
      throw new BadGatewayException(
        `AI JD analysis failed validation: ${details || 'invalid shape'}`,
      );
    }

    if (kind === 'extract') {
      const extract = instance as JdExtractResultDto;
      return {
        summary: extract.summary,
        requiredSkills: extract.requiredSkills,
        preferredSkills: extract.preferredSkills,
        responsibilities: extract.responsibilities,
        yearsOfExperience: extract.yearsOfExperience,
        education: extract.education,
        location: extract.location,
        salary: extract.salary,
        employmentType: extract.employmentType,
        technologies: extract.technologies,
      };
    }

    const analyze = instance as JdAnalyzeResultDto;
    return {
      summary: analyze.summary,
      requiredSkills: analyze.requiredSkills,
      preferredSkills: analyze.preferredSkills,
      responsibilities: analyze.responsibilities,
      yearsOfExperience: analyze.yearsOfExperience,
      education: analyze.education,
      location: analyze.location,
      salary: analyze.salary,
      employmentType: analyze.employmentType,
      technologies: analyze.technologies,
      fitScore: analyze.fitScore,
      missingSkills: analyze.missingSkills,
      strengths: analyze.strengths,
      recommendation: analyze.recommendation,
    };
  }

  private buildCandidateContext(
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
  ) {
    const skills = [
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
      ...(candidate.cloudSkills ?? []),
      ...(candidate.devopsSkills ?? []),
      ...(candidate.aiSkills ?? []),
      ...(candidate.softSkills ?? []),
    ];

    return [
      `Name: ${candidate.fullName ?? 'Unknown'}`,
      `Current role: ${candidate.currentDesignation ?? 'Unknown'}`,
      `Experience months: ${candidate.totalExperienceMonths ?? 'Unknown'}`,
      `Location: ${candidate.location ?? 'Unknown'}`,
      `Preferred roles: ${(candidate.preferredRoles ?? []).join(', ') || 'None'}`,
      `Preferred locations: ${(candidate.preferredLocations ?? []).join(', ') || 'None'}`,
      `Skills: ${skills.join(', ') || 'None'}`,
      `Summary: ${candidate.professionalSummary ?? 'None'}`,
    ].join('\n');
  }

  private toResponse(row: JdAnalysisEntity) {
    return {
      id: row.id,
      jobTitle: row.jobTitle ?? null,
      companyName: row.companyName ?? null,
      jobDescription: row.jobDescription,
      source: row.source,
      kind: row.kind,
      structured: row.structured,
      humanReadableSummary: row.humanReadableSummary,
      provider: row.provider,
      fitScore: row.fitScore ?? null,
      recommendation: row.recommendation ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

export function normalizeStructured(
  input: Record<string, unknown>,
): Record<string, unknown> {
  return {
    summary: asString(input.summary) ?? '',
    requiredSkills: asStringList(input.requiredSkills),
    preferredSkills: asStringList(input.preferredSkills),
    responsibilities: asStringList(input.responsibilities),
    yearsOfExperience: asNullableString(input.yearsOfExperience),
    education: asNullableString(input.education),
    location: asNullableString(input.location),
    salary: asNullableString(input.salary),
    employmentType: asNullableString(input.employmentType),
    technologies: asStringList(input.technologies),
    fitScore: asFitScore(input.fitScore),
    missingSkills: asStringList(input.missingSkills),
    strengths: asStringList(input.strengths),
    recommendation: asRecommendation(input.recommendation),
  };
}

export function buildHumanReadableSummary(
  structured: JdStructuredResult,
  kind: JdAnalysisKind,
) {
  const lines = [
    structured.summary.trim(),
    '',
    `Required skills: ${structured.requiredSkills.join(', ') || 'None listed'}`,
    `Preferred skills: ${structured.preferredSkills.join(', ') || 'None listed'}`,
    `Technologies: ${structured.technologies.join(', ') || 'None listed'}`,
  ];

  if (structured.location) {
    lines.push(`Location: ${structured.location}`);
  }
  if (structured.employmentType) {
    lines.push(`Employment type: ${structured.employmentType}`);
  }
  if (structured.yearsOfExperience) {
    lines.push(`Experience: ${structured.yearsOfExperience}`);
  }
  if (structured.salary) {
    lines.push(`Salary: ${structured.salary}`);
  }

  if (kind === 'analyze') {
    lines.push('');
    lines.push(`Fit score: ${structured.fitScore ?? 'n/a'}/100`);
    lines.push(`Recommendation: ${structured.recommendation ?? 'n/a'}`);
    if (structured.missingSkills?.length) {
      lines.push(`Missing skills: ${structured.missingSkills.join(', ')}`);
    }
    if (structured.strengths?.length) {
      lines.push(`Strengths: ${structured.strengths.join(', ')}`);
    }
  }

  return lines.join('\n').trim();
}

function asString(value: unknown) {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

function asNullableString(value: unknown) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return asString(value) ?? null;
}

function asStringList(value: unknown) {
  if (!value) {
    return [] as string[];
  }

  const list = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      list
        .map((item) => asString(item))
        .filter((item): item is string => Boolean(item)),
    ),
  ];
}

function asFitScore(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.min(100, Math.round(parsed)));
    }
  }
  return 0;
}

function asRecommendation(value: unknown) {
  if (value === 'Apply' || value === 'Maybe' || value === 'Skip') {
    return value;
  }
  return 'Maybe';
}
