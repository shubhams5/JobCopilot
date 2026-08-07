import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import {
  FitScoreBreakdownItem,
  FitScoreCriteriaSnapshot,
  FitScoreEntity,
  FitScoreRecommendation,
} from './fit-score.entity';

@Injectable()
export class FitScoringService {
  constructor(
    @InjectRepository(FitScoreEntity)
    private readonly fitScoresRepository: Repository<FitScoreEntity>,
  ) {}

  async scoreJobLead(jobLead: JobLeadEntity, dto: FitScoreCriteriaDto) {
    const criteria = this.normalizeCriteria(dto);
    const searchableText = [
      jobLead.title,
      jobLead.company,
      jobLead.location,
      jobLead.description,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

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
      titleText.includes(normalizedRole) ||
      searchableText.includes(normalizedRole)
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

    // "Senior Software Engineer" should match title "Software Engineer"
    // and "Backend Engineer" should match "Senior Backend Engineer".
    const titleHits = roleTokens.filter((token) => titleText.includes(token));
    if (titleHits.length >= Math.ceil(roleTokens.length * 0.6)) {
      return true;
    }

    const synonyms: Record<string, string[]> = {
      engineer: ['developer', 'dev', 'programmer'],
      developer: ['engineer', 'dev', 'programmer'],
      backend: ['back-end', 'back end', 'server', 'api', 'node'],
      full: ['frontend', 'front-end', 'front end', 'full-stack', 'full stack', 'react'],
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
    const expandedTitle = ` ${titleText} `;
    const synonymHits = roleTokens.filter((token) => {
      if (expandedTitle.includes(` ${token} `) || titleText.includes(token)) {
        return true;
      }
      return (synonyms[token] ?? []).some((syn) => titleText.includes(syn));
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

    const matched = this.findMatches(searchableText, requiredSkills);
    // Cap denominator so long skill lists (backend+frontend+devops) do not
    // bury real overlap like React.js + TypeScript + Next.js on a JD.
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

    const matched = this.findMatches(searchableText, preferredSkills);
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
    }`.toLowerCase();
    const matched = this.findMatches(locationText, locations);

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
    const matched = this.findMatches(searchableText, excludedKeywords);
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

  private findMatches(searchableText: string, terms: string[]) {
    const haystack = this.normalizeMatchText(searchableText);
    return terms.filter((term) =>
      haystack.includes(this.normalizeMatchText(term)),
    );
  }

  private normalizeMatchText(value: string) {
    return value
      .toLowerCase()
      .replace(/node\.?\s*js/g, 'nodejs')
      .replace(/react\.?\s*js/g, 'reactjs')
      .replace(/next\.?\s*js/g, 'nextjs')
      .replace(/[^a-z0-9+#]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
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
