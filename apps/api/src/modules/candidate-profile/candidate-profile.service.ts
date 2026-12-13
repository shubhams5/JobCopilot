import { Injectable } from '@nestjs/common';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import { UpsertCandidateProfileDto } from './candidate-profile.dto';

@Injectable()
export class CandidateProfileService {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  async get() {
    const candidate = await this.candidateMemoryService.getCandidate();
    return this.toLegacyResponse(candidate);
  }

  async upsert(dto: UpsertCandidateProfileDto) {
    const current = await this.candidateMemoryService.getCandidate();
    const preferredRoles = normalizeStringList(
      dto.defaultQueries ??
        (dto.defaultQuery ? [dto.defaultQuery] : undefined) ??
        dto.preferredSkills ??
        current.preferredRoles,
    );
    const mergedSkills = normalizeStringList(
      dto.skills ?? collectAllSkills(current),
    );

    const mergedScreeningAnswers = {
      ...(current.screeningAnswers ?? {}),
      ...(dto.answerBank ?? {}),
    };

    await this.candidateMemoryService.updateCandidate({
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone,
      location: dto.location ?? dto.defaultLocation,
      linkedinUrl: dto.linkedInUrl,
      githubUrl: dto.githubUrl,
      portfolioUrl: dto.portfolioUrl,
      resumeFileId: dto.resumeFileId,
      preferredLocations: dto.defaultLocation
        ? normalizeStringList([
            dto.defaultLocation,
            ...(current.preferredLocations ?? []),
          ])
        : undefined,
      preferredRoles,
      backendSkills: mergedSkills,
      screeningAnswers: mergedScreeningAnswers,
      autoGenerateCoverLetter:
        dto.coverLetter != null
          ? dto.coverLetter.trim().length > 0
          : current.autoGenerateCoverLetter,
    });

    const updated = await this.candidateMemoryService.getCandidate();
    return this.toLegacyResponse(updated);
  }

  async getProfileForMerge(): Promise<{
    profile: Partial<CandidateProfileDto>;
    resolvedResumePath?: string;
    answerBank: Record<string, string>;
    skills: string[];
    preferredSkills: string[];
    defaultQueries: string[];
    defaultFitCriteria: FitScoreCriteriaDto | null;
  }> {
    const existing = await this.candidateMemoryService.getCandidate();
    const skills = collectAllSkills(existing);
    const preferredSkills = normalizeStringList(existing.aiSkills ?? []);
    const defaultQueries = normalizeStringList(existing.preferredRoles ?? []);
    const resolvedResume = existing.resumeFileId
      ? await this.candidateMemoryService.resolveResumePathForCandidate(
          existing.resumeFileId,
        )
      : null;
    return {
      profile: {
        fullName: existing.fullName ?? undefined,
        email: existing.email ?? undefined,
        phone: existing.phone ?? undefined,
        location: existing.location ?? undefined,
        linkedInUrl: existing.linkedinUrl ?? undefined,
        githubUrl: existing.githubUrl ?? undefined,
        portfolioUrl: existing.portfolioUrl ?? undefined,
        resumeFileId: resolvedResume?.resumeFileId,
        coverLetter: undefined,
      },
      resolvedResumePath: resolvedResume?.filePath,
      answerBank: existing.screeningAnswers ?? {},
      skills,
      preferredSkills,
      defaultQueries,
      defaultFitCriteria:
        skills.length || preferredSkills.length || defaultQueries.length
          ? {
              targetRoles: defaultQueries,
              requiredSkills: skills,
              preferredSkills,
              locations: existing.preferredLocations ?? [],
            }
          : null,
    };
  }

  private toLegacyResponse(
    profile: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
  ) {
    const skills = collectAllSkills(profile);
    const preferredSkills = normalizeStringList(profile.aiSkills ?? []);
    const defaultQueries = normalizeStringList(profile.preferredRoles ?? []);
    return {
      id: profile.id,
      fullName: profile.fullName ?? null,
      email: profile.email ?? null,
      phone: profile.phone ?? null,
      location: profile.location ?? null,
      linkedInUrl: profile.linkedinUrl ?? null,
      githubUrl: profile.githubUrl ?? null,
      portfolioUrl: profile.portfolioUrl ?? null,
      resumeFileId: profile.resumeFileId ?? null,
      resumePath: null,
      coverLetter: null,
      answerBank: profile.screeningAnswers ?? {},
      skills,
      preferredSkills,
      defaultSource: null,
      defaultLocation: profile.location ?? null,
      defaultQuery: defaultQueries[0] ?? null,
      defaultQueries,
      defaultRelevanceMode: null,
      defaultMinFitScore: null,
      defaultNaukriMode: null,
      defaultLimit: null,
      defaultFitCriteria:
        skills.length || preferredSkills.length || defaultQueries.length
          ? {
              targetRoles: defaultQueries,
              requiredSkills: skills,
              preferredSkills,
              locations: profile.preferredLocations ?? [],
            }
          : null,
      createdAt: profile.createdAt ?? null,
      updatedAt: profile.updatedAt ?? null,
    };
  }
}

function normalizeStringList(values?: string[] | string | null) {
  if (!values) {
    return [] as string[];
  }

  const list = Array.isArray(values) ? values : [values];
  return [
    ...new Set(
      list
        .flatMap((value) => value.split(/[\n,]+/))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

function collectAllSkills(
  profile: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>,
) {
  return normalizeStringList([
    ...(profile.backendSkills ?? []),
    ...(profile.frontendSkills ?? []),
    ...(profile.databaseSkills ?? []),
    ...(profile.cloudSkills ?? []),
    ...(profile.devopsSkills ?? []),
  ]);
}
