import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { UpsertCandidateProfileDto } from './candidate-profile.dto';
import { CandidateProfileEntity } from './candidate-profile.entity';

@Injectable()
export class CandidateProfileService {
  constructor(
    @InjectRepository(CandidateProfileEntity)
    private readonly profilesRepository: Repository<CandidateProfileEntity>,
  ) {}

  async get() {
    const profile = await this.findExisting();
    return this.toResponse(profile);
  }

  async upsert(dto: UpsertCandidateProfileDto) {
    const existing = await this.findExisting();
    const profile =
      existing ??
      this.profilesRepository.create({
        answerBank: {},
        skills: [],
        preferredSkills: [],
        defaultQueries: [],
      });

    const defaultQueries = normalizeStringList(
      dto.defaultQueries ??
        (dto.defaultQuery ? [dto.defaultQuery] : undefined) ??
        profile.defaultQueries,
    );
    const skills = normalizeStringList(dto.skills ?? profile.skills);
    const preferredSkills = normalizeStringList(
      dto.preferredSkills ?? profile.preferredSkills,
    );

    const defaultFitCriteria = dto.defaultFitCriteria ??
      profile.defaultFitCriteria ?? {
        requiredSkills: skills,
        preferredSkills,
      };

    if (!dto.defaultFitCriteria) {
      defaultFitCriteria.requiredSkills = skills;
      defaultFitCriteria.preferredSkills = preferredSkills;
    }

    Object.assign(profile, {
      fullName: dto.fullName ?? profile.fullName,
      email: dto.email ?? profile.email,
      phone: dto.phone ?? profile.phone,
      location: dto.location ?? profile.location,
      linkedInUrl: dto.linkedInUrl ?? profile.linkedInUrl,
      githubUrl: dto.githubUrl ?? profile.githubUrl,
      portfolioUrl: dto.portfolioUrl ?? profile.portfolioUrl,
      resumePath: dto.resumePath ?? profile.resumePath,
      coverLetter: dto.coverLetter ?? profile.coverLetter,
      answerBank: dto.answerBank ?? profile.answerBank ?? {},
      skills,
      preferredSkills,
      defaultSource: dto.defaultSource ?? profile.defaultSource,
      defaultLocation: dto.defaultLocation ?? profile.defaultLocation,
      defaultQuery: defaultQueries[0] ?? dto.defaultQuery ?? profile.defaultQuery,
      defaultQueries,
      defaultRelevanceMode:
        dto.defaultRelevanceMode ?? profile.defaultRelevanceMode,
      defaultMinFitScore: dto.defaultMinFitScore ?? profile.defaultMinFitScore,
      defaultNaukriMode: dto.defaultNaukriMode ?? profile.defaultNaukriMode,
      defaultLimit: dto.defaultLimit ?? profile.defaultLimit,
      defaultFitCriteria,
    });

    const saved = await this.profilesRepository.save(profile);
    return this.toResponse(saved);
  }

  async getProfileForMerge(): Promise<{
    profile: Partial<CandidateProfileDto>;
    answerBank: Record<string, string>;
    skills: string[];
    preferredSkills: string[];
    defaultQueries: string[];
    defaultFitCriteria: CandidateProfileEntity['defaultFitCriteria'];
  }> {
    const existing = await this.findExisting();
    if (!existing) {
      return {
        profile: {},
        answerBank: {},
        skills: [],
        preferredSkills: [],
        defaultQueries: [],
        defaultFitCriteria: null,
      };
    }

    return {
      profile: {
        fullName: existing.fullName,
        email: existing.email,
        phone: existing.phone,
        location: existing.location,
        linkedInUrl: existing.linkedInUrl,
        githubUrl: existing.githubUrl,
        portfolioUrl: existing.portfolioUrl,
        resumePath: existing.resumePath,
        coverLetter: existing.coverLetter,
      },
      answerBank: existing.answerBank ?? {},
      skills: existing.skills ?? [],
      preferredSkills: existing.preferredSkills ?? [],
      defaultQueries: normalizeStringList(
        existing.defaultQueries?.length
          ? existing.defaultQueries
          : existing.defaultQuery
            ? [existing.defaultQuery]
            : [],
      ),
      defaultFitCriteria: existing.defaultFitCriteria ?? null,
    };
  }

  private async findExisting() {
    return this.profilesRepository
      .find({
        order: { createdAt: 'ASC' },
        take: 1,
      })
      .then((rows) => rows[0] ?? null);
  }

  private toResponse(profile: CandidateProfileEntity | null) {
    if (!profile) {
      return {
        id: null,
        fullName: null,
        email: null,
        phone: null,
        location: null,
        linkedInUrl: null,
        githubUrl: null,
        portfolioUrl: null,
        resumePath: null,
        coverLetter: null,
        answerBank: {},
        skills: [],
        preferredSkills: [],
        defaultSource: null,
        defaultLocation: null,
        defaultQuery: null,
        defaultQueries: [],
        defaultRelevanceMode: null,
        defaultMinFitScore: null,
        defaultNaukriMode: null,
        defaultLimit: null,
        defaultFitCriteria: null,
        createdAt: null,
        updatedAt: null,
      };
    }

    const defaultQueries = normalizeStringList(
      profile.defaultQueries?.length
        ? profile.defaultQueries
        : profile.defaultQuery
          ? [profile.defaultQuery]
          : [],
    );

    return {
      id: profile.id,
      fullName: profile.fullName ?? null,
      email: profile.email ?? null,
      phone: profile.phone ?? null,
      location: profile.location ?? null,
      linkedInUrl: profile.linkedInUrl ?? null,
      githubUrl: profile.githubUrl ?? null,
      portfolioUrl: profile.portfolioUrl ?? null,
      resumePath: profile.resumePath ?? null,
      coverLetter: profile.coverLetter ?? null,
      answerBank: profile.answerBank ?? {},
      skills: profile.skills ?? [],
      preferredSkills: profile.preferredSkills ?? [],
      defaultSource: profile.defaultSource ?? null,
      defaultLocation: profile.defaultLocation ?? null,
      defaultQuery: defaultQueries[0] ?? profile.defaultQuery ?? null,
      defaultQueries,
      defaultRelevanceMode: profile.defaultRelevanceMode ?? null,
      defaultMinFitScore: profile.defaultMinFitScore ?? null,
      defaultNaukriMode: profile.defaultNaukriMode ?? null,
      defaultLimit: profile.defaultLimit ?? null,
      defaultFitCriteria: profile.defaultFitCriteria ?? null,
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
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
