import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';

@Injectable()
export class CoverLetterService {
  constructor(
    private readonly aiService: AiService,
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  async generate(args: {
    jobTitle?: string;
    companyName?: string;
    jobDescription?: string;
    required: boolean;
    existing?: string;
  }) {
    if (args.existing?.trim()) {
      return args.existing.trim();
    }
    if (!args.required) {
      return '';
    }

    const candidate = await this.candidateMemoryService.getCandidate();
    const prompt = `Write a concise cover letter (180-250 words) for this application.
Job title: ${args.jobTitle ?? 'Unknown'}
Company: ${args.companyName ?? 'Unknown'}
Job description:
${args.jobDescription ?? 'Not provided'}

Candidate:
Name: ${candidate.fullName ?? ''}
Current role: ${candidate.currentDesignation ?? ''} at ${candidate.currentCompany ?? ''}
Summary: ${candidate.professionalSummary ?? ''}
Skills: ${[
      ...(candidate.backendSkills ?? []),
      ...(candidate.frontendSkills ?? []),
      ...(candidate.databaseSkills ?? []),
    ].join(', ')}

Return only the cover letter body.`;

    return this.aiService.generateText(prompt);
  }
}
