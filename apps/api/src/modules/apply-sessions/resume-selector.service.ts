import { Injectable } from '@nestjs/common';
import { basename } from 'node:path';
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
    overrideResumeFileId?: string;
  }): Promise<ApplyResumeSelection | null> {
    const candidate = await this.candidateMemoryService.getCandidate();
    const resolved =
      await this.candidateMemoryService.resolveResumePathForCandidate(
        args.overrideResumeFileId,
      );
    if (!resolved) {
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
      resumeFileId: resolved.resumeFileId,
      path: resolved.filePath,
      label: candidate.resumeVersion?.trim() || basename(resolved.filePath),
      recommended: !args.overrideResumeFileId,
      score,
      rationale: args.overrideResumeFileId
        ? 'User selected resume file'
        : matched.length
          ? `Matched skills: ${matched.slice(0, 8).join(', ')}`
          : 'Uploaded resume on Candidate Memory',
    };
  }
}
