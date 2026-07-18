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
    const profile = existing ?? this.profilesRepository.create({ answerBank: {} });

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
      defaultSource: dto.defaultSource ?? profile.defaultSource,
      defaultLocation: dto.defaultLocation ?? profile.defaultLocation,
      defaultQuery: dto.defaultQuery ?? profile.defaultQuery,
      defaultRelevanceMode:
        dto.defaultRelevanceMode ?? profile.defaultRelevanceMode,
      defaultMinFitScore: dto.defaultMinFitScore ?? profile.defaultMinFitScore,
      defaultNaukriMode: dto.defaultNaukriMode ?? profile.defaultNaukriMode,
      defaultLimit: dto.defaultLimit ?? profile.defaultLimit,
      defaultFitCriteria:
        dto.defaultFitCriteria ?? profile.defaultFitCriteria ?? null,
    });

    const saved = await this.profilesRepository.save(profile);
    return this.toResponse(saved);
  }

  async getProfileForMerge(): Promise<{
    profile: Partial<CandidateProfileDto>;
    answerBank: Record<string, string>;
  }> {
    const existing = await this.findExisting();
    if (!existing) {
      return { profile: {}, answerBank: {} };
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
    };
  }

  private async findExisting() {
    return this.profilesRepository.find({
      order: { createdAt: 'ASC' },
      take: 1,
    }).then((rows) => rows[0] ?? null);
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
        defaultSource: null,
        defaultLocation: null,
        defaultQuery: null,
        defaultRelevanceMode: null,
        defaultMinFitScore: null,
        defaultNaukriMode: null,
        defaultLimit: null,
        defaultFitCriteria: null,
        createdAt: null,
        updatedAt: null,
      };
    }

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
      defaultSource: profile.defaultSource ?? null,
      defaultLocation: profile.defaultLocation ?? null,
      defaultQuery: profile.defaultQuery ?? null,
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
