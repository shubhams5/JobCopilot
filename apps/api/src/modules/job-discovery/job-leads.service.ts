import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FitScoringService } from '../fit-scoring/fit-scoring.service';
import { canonicalizeJobUrl } from './email-alert-parsers';
import {
  CreateJobLeadDto,
  FitScoreCriteriaDto,
  JobLeadFilterDto,
  RankJobLeadsDto,
  UpdateJobLeadStatusDto,
} from './job-lead.dto';
import { JobLeadEntity, JobLeadStatus } from './job-lead.entity';

@Injectable()
export class JobLeadsService {
  constructor(
    @InjectRepository(JobLeadEntity)
    private readonly jobLeadsRepository: Repository<JobLeadEntity>,
    private readonly fitScoringService: FitScoringService,
  ) {}

  async create(dto: CreateJobLeadDto) {
    const normalizedUrl = canonicalizeJobUrl(dto.url) || dto.url;
    const existingLead = await this.jobLeadsRepository.findOne({
      where: {
        source: dto.source,
        url: normalizedUrl,
      },
    });

    if (existingLead) {
      Object.assign(existingLead, {
        externalId: dto.externalId ?? existingLead.externalId,
        title: dto.title,
        company: dto.company,
        location: dto.location,
        description: dto.description,
        remote: dto.remote,
        salaryMin: dto.salaryMin,
        salaryMax: dto.salaryMax,
        metadata: dto.metadata ?? existingLead.metadata,
      });

      await this.jobLeadsRepository.save(existingLead);
      return this.findOne(existingLead.id);
    }

    const lead = this.jobLeadsRepository.create({
      ...dto,
      url: normalizedUrl,
      status: 'Discovered',
    });

    const savedLead = await this.jobLeadsRepository.save(lead);
    return this.findOne(savedLead.id);
  }

  async findAll(filters: JobLeadFilterDto = {}) {
    const query = this.jobLeadsRepository
      .createQueryBuilder('jobLead')
      .leftJoinAndSelect('jobLead.application', 'application')
      .leftJoinAndSelect('jobLead.fitScores', 'fitScores')
      .orderBy('jobLead.updatedAt', 'DESC')
      .addOrderBy('fitScores.createdAt', 'DESC')
      .take(this.getLimit(filters.limit));

    if (filters.source) {
      query.andWhere('jobLead.source = :source', { source: filters.source });
    }

    if (filters.status) {
      query.andWhere('jobLead.status = :status', { status: filters.status });
    }

    if (filters.query?.trim()) {
      query.andWhere(
        '(jobLead.title ILIKE :query OR jobLead.company ILIKE :query OR jobLead.description ILIKE :query)',
        { query: `%${filters.query.trim()}%` },
      );
    }

    const leads = await query.getMany();

    if (filters.sort === 'score') {
      return [...leads].sort((a, b) => {
        const scoreA = a.fitScores?.[0]?.score ?? -1;
        const scoreB = b.fitScores?.[0]?.score ?? -1;
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });
    }

    return leads;
  }

  async findOne(id: string) {
    const lead = await this.jobLeadsRepository.findOne({
      where: { id },
      relations: {
        application: true,
        fitScores: true,
      },
      order: {
        fitScores: {
          createdAt: 'DESC',
        },
      },
    });

    if (!lead) {
      throw new NotFoundException(`Job lead ${id} not found`);
    }

    return lead;
  }

  async updateStatus(id: string, dto: UpdateJobLeadStatusDto) {
    const lead = await this.findOne(id);
    lead.status = dto.status;
    await this.jobLeadsRepository.save(lead);
    return this.findOne(id);
  }

  async removeMany(ids: string[]) {
    const result = await this.jobLeadsRepository.delete(ids);
    return { deleted: result.affected ?? 0 };
  }

  async score(id: string, dto: FitScoreCriteriaDto) {
    const lead = await this.findOne(id);
    const ruleFilter = this.fitScoringService.evaluateRuleFilters(lead, dto);
    const fitScore = await this.fitScoringService.scoreJobLead(lead, dto);

    if (lead.status !== 'Applied' && lead.status !== 'Ignored') {
      lead.status = ruleFilter.passed
        ? this.getStatusForScore(fitScore.score)
        : 'Rejected';
      await this.jobLeadsRepository.save(lead);
    }

    return {
      ...(await this.findOne(id)),
      latestFitScore: fitScore,
    };
  }

  async rankQueue(dto: RankJobLeadsDto) {
    const leads = await this.findAll({
      limit: Math.min(dto.limit ?? 50, 100),
    });

    const activeLeads = leads.filter(
      (lead) => lead.status !== 'Applied' && lead.status !== 'Ignored',
    );

    const { results, llmUsed, filteredOut } =
      await this.fitScoringService.rankJobLeads(activeLeads, dto, {
        useLlm: dto.useLlm,
        topN: dto.topN,
      });

    for (const item of results) {
      item.jobLead.status = item.ruleFilter.passed
        ? this.getStatusForScore(item.fitScore.score)
        : 'Rejected';
      await this.jobLeadsRepository.save(item.jobLead);
    }

    return {
      rankedCount: results.length,
      filteredOut,
      llmUsed,
      ranked: results.map((item) => ({
        ...item.jobLead,
        latestFitScore: item.fitScore,
        ruleFilter: item.ruleFilter,
        llmApplied: item.llmApplied,
      })),
    };
  }

  private getLimit(limit?: number) {
    if (!limit || limit < 1) {
      return 50;
    }

    return Math.min(limit, 100);
  }

  private getStatusForScore(score: number): JobLeadStatus {
    return score >= 55 ? 'Qualified' : 'Rejected';
  }
}
