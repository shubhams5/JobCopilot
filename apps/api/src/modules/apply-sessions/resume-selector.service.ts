import { Injectable } from '@nestjs/common';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { ApplyResumeSelection } from './form-engine/normalized-field';

@Injectable()
export class ResumeSelectorService {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  async recommend(args: {
    jobTitle?: string;
    jobDescription?: string;
    overridePath?: string;
  }): Promise<ApplyResumeSelection | null> {
    const candidate = await this.candidateMemoryService.getCandidate();
    const path = args.overridePath?.trim() || candidate.resumeFileId?.trim();
    if (!path) {
      return null;
    }

    const skills = [
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
      ...(candidate.cloudSkills ?? []),
      ...(candidate.devopsSkills ?? []),
      ...(candidate.aiSkills ?? []),
    ].map((skill) => skill.toLowerCase());

    const haystack = `${args.jobTitle ?? ''} ${args.jobDescription ?? ''} ${candidate.resumeText ?? ''}`.toLowerCase();
    const matched = skills.filter((skill) => haystack.includes(skill));
    const score = Math.min(
      100,
      Math.round((matched.length / Math.max(skills.length, 1)) * 70) +
        (candidate.resumeText ? 20 : 10) +
        (args.jobTitle ? 10 : 0),
    );

    return {
      path,
      label: path.split(/[/\\]/).pop() || path,
      recommended: !args.overridePath,
      score,
      rationale: args.overridePath
        ? 'User override'
        : matched.length
          ? `Matched skills: ${matched.slice(0, 8).join(', ')}`
          : 'Only available resume on Candidate Memory',
    };
  }
}
