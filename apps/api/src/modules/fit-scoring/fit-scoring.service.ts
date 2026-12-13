import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiService } from '../ai/ai.service';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import {
  FitScoreBreakdownItem,
  FitScoreCriteriaSnapshot,
  FitScoreEntity,
  FitScoreRecommendation,
} from './fit-score.entity';
import {
  findKeywordMatches,
  findSkillMatches,
  matchesTermWithBoundaries,
} from './skill-matcher';

export type RuleFilterEvaluation = {
  passed: boolean;
  reasons: string[];
};

export type RankedLeadResult = {
  jobLead: JobLeadEntity;
  fitScore: FitScoreEntity;
  ruleFilter: RuleFilterEvaluation;
  llmApplied: boolean;
};

@Injectable()
export class FitScoringService {
  constructor(
    @InjectRepository(FitScoreEntity)
    private readonly fitScoresRepository: Repository<FitScoreEntity>,
    @Optional() private readonly aiService?: AiService,
  ) {}

  evaluateRuleFilters(
    jobLead: JobLeadEntity,
    dto: FitScoreCriteriaDto,
  ): RuleFilterEvaluation {
    const criteria = this.normalizeCriteria(dto);
    const searchableText = this.buildSearchableText(jobLead);
    const reasons: string[] = [];

    const excludedHits = findKeywordMatches(
      searchableText,
      criteria.excludedKeywords,
    );
    if (excludedHits.length > 0) {
      reasons.push(`Excluded keywords matched: ${excludedHits.join(', ')}`);
    }

    if (criteria.minimumSalary) {
      const advertisedMax = jobLead.salaryMax ?? jobLead.salaryMin;
      if (
        typeof advertisedMax === 'number' &&
        advertisedMax > 0 &&
        advertisedMax < criteria.minimumSalary
      ) {
        reasons.push(
          `Advertised salary (${advertisedMax}) is below minimum (${criteria.minimumSalary})`,
        );
      }
    }

    if (
      criteria.locations.length > 0 &&
      jobLead.location?.trim() &&
      !jobLead.remote
    ) {
      const locationText = jobLead.location;
      const locHits = findKeywordMatches(locationText, criteria.locations);
      if (locHits.length === 0) {
        reasons.push(
          `Location "${jobLead.location}" does not match preferred locations`,
        );
      }
    }

    return {
      passed: reasons.length === 0,
      reasons,
    };
  }

  async scoreJobLead(jobLead: JobLeadEntity, dto: FitScoreCriteriaDto) {
    const criteria = this.normalizeCriteria(dto);
    const searchableText = this.buildSearchableText(jobLead);

    const breakdown = [
      this.scoreRole(jobLead.title, searchableText, criteria.targetRoles),
      this.scoreRequiredSkills(searchableText, criteria.requiredSkills),
      this.scorePreferredSkills(searchableText, criteria.preferredSkills),
      this.scoreLocation(jobLead, criteria.locations),
      this.scoreSalary(jobLead, criteria.minimumSalary),
      this.scoreExclusions(searchableText, criteria.excludedKeywords),
    ];

    const rawScore =
      20 + breakdown.reduce((total, item) => total + item.score, 0);
    const score = Math.max(0, Math.min(100, Math.round(rawScore)));

    const fitScore = this.fitScoresRepository.create({
      jobLead,
      score,
      recommendation: this.getRecommendation(score),
      breakdown,
      criteria,
    });

    return this.fitScoresRepository.save(fitScore);
  }

  /**
   * Two-stage ranking pipeline:
   * 1. Deterministic rule filters & word-boundary/alias scoring run on every lead.
   * 2. Hard-filtered leads are excluded from LLM calls.
   * 3. Optional LLM re-ranking refines only the top-N rule-passing leads.
   */
  async rankJobLeads(
    leads: JobLeadEntity[],
    dto: FitScoreCriteriaDto,
    options: { useLlm?: boolean; topN?: number } = {},
  ): Promise<{ results: RankedLeadResult[]; llmUsed: boolean; filteredOut: number }> {
    const criteria = this.normalizeCriteria(dto);
    const evaluated: RankedLeadResult[] = [];

    for (const lead of leads) {
      const ruleFilter = this.evaluateRuleFilters(lead, criteria);
      const fitScore = await this.scoreJobLead(lead, criteria);
      evaluated.push({
        jobLead: lead,
        fitScore,
        ruleFilter,
        llmApplied: false,
      });
    }

    const passing = evaluated
      .filter((item) => item.ruleFilter.passed)
      .sort((a, b) => b.fitScore.score - a.fitScore.score);
    const failing = evaluated
      .filter((item) => !item.ruleFilter.passed)
      .sort((a, b) => b.fitScore.score - a.fitScore.score);

    let llmUsed = false;
    const topN = Math.max(1, Math.min(options.topN ?? 10, 20));
    const candidatesForLlm = passing.slice(0, topN);

    if (options.useLlm && this.aiService && candidatesForLlm.length > 0) {
      const llmAdjustments = await this.rankTopCandidatesWithLlm(
        candidatesForLlm,
        criteria,
      );

      if (llmAdjustments.size > 0) {
        llmUsed = true;
        for (const item of candidatesForLlm) {
          const adjustment = llmAdjustments.get(item.jobLead.id);
          if (!adjustment) {
            continue;
          }

          // Blend deterministic score (70%) + LLM score (30%) to keep ranking grounded
          const blended = Math.max(
            0,
            Math.min(
              100,
              Math.round(item.fitScore.score * 0.7 + adjustment.score * 0.3),
            ),
          );
          item.fitScore.score = blended;
          item.fitScore.recommendation = this.getRecommendation(blended);
          item.fitScore.breakdown = [
            ...item.fitScore.breakdown,
            {
              category: 'AI semantic ranking',
              score: Math.round(adjustment.score),
              maxScore: 100,
              matched: [],
              missing: [],
              note: adjustment.reason,
            },
          ];
          item.fitScore = await this.fitScoresRepository.save(item.fitScore);
          item.llmApplied = true;
        }
      }
    }

    const sortedPassing = [...passing].sort(
      (a, b) => b.fitScore.score - a.fitScore.score,
    );

    return {
      results: [...sortedPassing, ...failing],
      llmUsed,
      filteredOut: failing.length,
    };
  }

  private async rankTopCandidatesWithLlm(
    candidates: RankedLeadResult[],
    criteria: FitScoreCriteriaSnapshot,
  ): Promise<Map<string, { score: number; reason: string }>> {
    const map = new Map<string, { score: number; reason: string }>();
    if (!this.aiService) {
      return map;
    }

    const compactJobs = candidates.map((item) => ({
      id: item.jobLead.id,
      title: item.jobLead.title,
      company: item.jobLead.company,
      location: item.jobLead.location ?? (item.jobLead.remote ? 'Remote' : ''),
      ruleScore: item.fitScore.score,
      snippet: (item.jobLead.description ?? '').slice(0, 400),
    }));

    const prompt = [
      'Score each job lead from 0 to 100 for semantic fit against the candidate criteria.',
      `Target roles: ${criteria.targetRoles.join(', ') || 'Any'}`,
      `Required skills: ${criteria.requiredSkills.join(', ') || 'None specified'}`,
      `Preferred skills: ${criteria.preferredSkills.join(', ') || 'None specified'}`,
      `Preferred locations: ${criteria.locations.join(', ') || 'Any'}`,
      `Jobs: ${JSON.stringify(compactJobs)}`,
      'Return JSON array: [{"id":"...","score":0-100,"reason":"one short sentence"}]',
    ].join('\n');

    try {
      const response = await this.aiService.generateJson(prompt, 'fast');
      const parsed = JSON.parse(response.text) as Array<{
        id?: string;
        score?: number;
        reason?: string;
      }>;

      if (!Array.isArray(parsed)) {
        return map;
      }

      for (const entry of parsed) {
        if (
          typeof entry?.id === 'string' &&
          typeof entry?.score === 'number' &&
          Number.isFinite(entry.score)
        ) {
          map.set(entry.id, {
            score: Math.max(0, Math.min(100, entry.score)),
            reason:
              typeof entry.reason === 'string' && entry.reason.trim()
                ? entry.reason.trim()
                : 'LLM semantic fit evaluation.',
          });
        }
      }
    } catch {
      // Gracefully fall back to deterministic rule score when AI is unavailable.
    }

    return map;
  }

  private buildSearchableText(jobLead: JobLeadEntity): string {
    return [
      jobLead.title,
      jobLead.company,
      jobLead.location,
      jobLead.description,
    ]
      .filter(Boolean)
      .join(' ');
  }

  private normalizeCriteria(
    dto: FitScoreCriteriaDto,
  ): FitScoreCriteriaSnapshot {
    return {
      targetRoles: this.normalizeTerms(dto.targetRoles),
      requiredSkills: this.normalizeTerms(dto.requiredSkills),
      preferredSkills: this.normalizeTerms(dto.preferredSkills),
      excludedKeywords: this.normalizeTerms(dto.excludedKeywords),
      locations: this.normalizeTerms(dto.locations),
      minimumSalary: dto.minimumSalary,
    };
  }

  private normalizeTerms(values?: string[]) {
    return Array.from(
      new Set(
        (values ?? [])
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      ),
    );
  }

  private scoreRole(
    title: string,
    searchableText: string,
    targetRoles: string[],
  ): FitScoreBreakdownItem {
    if (targetRoles.length === 0) {
      return {
        category: 'Role alignment',
        score: 10,
        maxScore: 25,
        matched: [],
        missing: [],
        note: 'No target roles supplied, so role alignment is treated as neutral.',
      };
    }

    const titleText = title.toLowerCase();
    const matched = targetRoles.filter((role) =>
      this.roleMatchesText(role, titleText, searchableText),
    );

    return {
      category: 'Role alignment',
      score: matched.length > 0 ? 25 : 0,
      maxScore: 25,
      matched,
      missing: targetRoles.filter((role) => !matched.includes(role)),
      note:
        matched.length > 0
          ? 'The job title or description matches at least one target role.'
          : 'No target role matched the title or description.',
    };
  }

  private roleMatchesText(
    role: string,
    titleText: string,
    searchableText: string,
  ) {
    const normalizedRole = role.toLowerCase().trim();
    if (!normalizedRole) {
      return false;
    }
    if (
      matchesTermWithBoundaries(titleText, normalizedRole) ||
      matchesTermWithBoundaries(searchableText, normalizedRole)
    ) {
      return true;
    }

    const roleTokens = normalizedRole
      .split(/[^a-z0-9+#.]+/)
      .filter((token) => token.length > 2)
      .filter((token) => !['with', 'and', 'the', 'for'].includes(token));
    if (roleTokens.length === 0) {
      return false;
    }

    const titleHits = roleTokens.filter((token) =>
      matchesTermWithBoundaries(titleText, token),
    );
    if (titleHits.length >= Math.ceil(roleTokens.length * 0.6)) {
      return true;
    }

    const synonyms: Record<string, string[]> = {
      engineer: ['developer', 'developers', 'dev', 'programmer'],
      developer: ['engineer', 'engineers', 'dev', 'programmer'],
      backend: ['back-end', 'back end', 'server', 'api', 'node'],
      full: [
        'frontend',
        'front-end',
        'front end',
        'full-stack',
        'full stack',
        'react',
      ],
      fullstack: [
        'full-stack',
        'full stack',
        'frontend',
        'front-end',
        'front end',
        'react',
      ],
      stack: ['frontend', 'front-end', 'front end', 'full-stack', 'full stack'],
    };

    const synonymHits = roleTokens.filter((token) => {
      if (matchesTermWithBoundaries(titleText, token)) {
        return true;
      }
      return (synonyms[token] ?? []).some((syn) =>
        matchesTermWithBoundaries(titleText, syn),
      );
    });
    return synonymHits.length >= Math.ceil(roleTokens.length * 0.6);
  }

  private scoreRequiredSkills(
    searchableText: string,
    requiredSkills: string[],
  ): FitScoreBreakdownItem {
    if (requiredSkills.length === 0) {
      return {
        category: 'Required skills',
        score: 15,
        maxScore: 30,
        matched: [],
        missing: [],
        note: 'No required skills supplied, so required skill fit is treated as neutral.',
      };
    }

    const matched = findSkillMatches(searchableText, requiredSkills);
    const denominator = Math.min(requiredSkills.length, 5);
    const score = Math.round(Math.min(1, matched.length / denominator) * 30);

    return {
      category: 'Required skills',
      score,
      maxScore: 30,
      matched,
      missing: requiredSkills.filter((skill) => !matched.includes(skill)),
      note: `${matched.length} of ${requiredSkills.length} required skills matched.`,
    };
  }

  private scorePreferredSkills(
    searchableText: string,
    preferredSkills: string[],
  ): FitScoreBreakdownItem {
    if (preferredSkills.length === 0) {
      return {
        category: 'Preferred skills',
        score: 7,
        maxScore: 15,
        matched: [],
        missing: [],
        note: 'No preferred skills supplied, so preferred skill fit is treated as neutral.',
      };
    }

    const matched = findSkillMatches(searchableText, preferredSkills);
    const score = Math.round((matched.length / preferredSkills.length) * 15);

    return {
      category: 'Preferred skills',
      score,
      maxScore: 15,
      matched,
      missing: preferredSkills.filter((skill) => !matched.includes(skill)),
      note: `${matched.length} of ${preferredSkills.length} preferred skills matched.`,
    };
  }

  private scoreLocation(
    jobLead: JobLeadEntity,
    locations: string[],
  ): FitScoreBreakdownItem {
    if (locations.length === 0) {
      return {
        category: 'Location',
        score: 5,
        maxScore: 10,
        matched: [],
        missing: [],
        note: 'No preferred locations supplied, so location fit is treated as neutral.',
      };
    }

    const locationText = `${jobLead.location ?? ''} ${
      jobLead.remote ? 'remote' : ''
    }`;
    const matched = findKeywordMatches(locationText, locations);

    return {
      category: 'Location',
      score: matched.length > 0 ? 10 : 0,
      maxScore: 10,
      matched,
      missing: locations.filter((location) => !matched.includes(location)),
      note:
        matched.length > 0
          ? 'The job location matches the preferred locations.'
          : 'The job location does not match the preferred locations.',
    };
  }

  private scoreSalary(
    jobLead: JobLeadEntity,
    minimumSalary?: number,
  ): FitScoreBreakdownItem {
    if (!minimumSalary) {
      return {
        category: 'Salary',
        score: 5,
        maxScore: 10,
        matched: [],
        missing: [],
        note: 'No minimum salary supplied, so salary fit is treated as neutral.',
      };
    }

    const advertisedMax = jobLead.salaryMax ?? jobLead.salaryMin;
    const isMatch =
      typeof advertisedMax === 'number' && advertisedMax >= minimumSalary;

    return {
      category: 'Salary',
      score: isMatch ? 10 : 0,
      maxScore: 10,
      matched: isMatch ? [`${advertisedMax}`] : [],
      missing: isMatch ? [] : [`minimum ${minimumSalary}`],
      note: isMatch
        ? 'The advertised salary range meets the minimum salary.'
        : 'The advertised salary range is missing or below the minimum salary.',
    };
  }

  private scoreExclusions(
    searchableText: string,
    excludedKeywords: string[],
  ): FitScoreBreakdownItem {
    const matched = findKeywordMatches(searchableText, excludedKeywords);
    const penalty = matched.length > 0 ? -30 : 0;

    return {
      category: 'Exclusions',
      score: penalty,
      maxScore: 0,
      matched,
      missing: [],
      note:
        matched.length > 0
          ? 'Excluded keywords were found in the job text.'
          : 'No excluded keywords were found.',
    };
  }

  private getRecommendation(score: number): FitScoreRecommendation {
    if (score >= 75) {
      return 'Strong fit';
    }

    if (score >= 55) {
      return 'Potential fit';
    }

    if (score >= 35) {
      return 'Weak fit';
    }

    return 'Not recommended';
  }
}
