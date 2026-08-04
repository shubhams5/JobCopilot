import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import OpenAI from 'openai';
import { prompts } from './prompts.config';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';

type AiProvider = 'auto' | 'ollama' | 'openai';

type AiHealthStatus = {
  configuredProvider: AiProvider;
  activeProvider: 'ollama' | 'openai' | null;
  available: boolean;
  model: string | null;
  message: string;
};

@Injectable()
export class AiService {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  private readonly openAiModel = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
  private readonly ollamaModel =
    process.env.OLLAMA_MODEL || 'qwen2.5:7b-instruct';
  private readonly ollamaBaseUrl =
    process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';

  async generateOutreachEmail(
    company: string,
    role: string,
    tone?: 'formal' | 'casual',
  ) {
    const candidate = await this.candidateMemoryService.getCandidate();
    return this.generateEmail({
      candidate,
      job: { company, role },
      template: 'outreach',
      tone,
    });
  }

  async generateFollowUpEmail(
    company: string,
    role: string,
    tone?: 'formal' | 'casual',
  ) {
    const candidate = await this.candidateMemoryService.getCandidate();
    return this.generateEmail({
      candidate,
      job: { company, role },
      template: 'follow-up',
      tone,
    });
  }

  async summarizeJob(description: string) {
    const candidate = await this.candidateMemoryService.getCandidate();
    const prompt = `${prompts.summarizeJob(description)}\n\nCandidate context:\n${this.buildCandidateContext(candidate)}`;
    return this.generate(prompt);
  }

  async suggestResume(resume: string | undefined, job: string) {
    const candidate = await this.candidateMemoryService.getCandidate();
    const resumeText = candidate.resumeText?.trim() || resume?.trim();

    if (!resumeText) {
      throw new BadRequestException(
        'Resume text is missing. Import a resume in Candidate Memory or provide resume content in this request.',
      );
    }

    const prompt = `${prompts.resume(resumeText, job)}\n\nCandidate context:\n${this.buildCandidateContext(candidate)}`;
    return this.generate(prompt);
  }

  async generateEmail(args: {
    candidate: Awaited<ReturnType<CandidateMemoryService['getCandidate']>>;
    job: { company: string; role: string };
    template: 'outreach' | 'follow-up';
    tone?: 'formal' | 'casual';
  }) {
    const prompt =
      args.template === 'outreach'
        ? prompts.outreach(args.job.company, args.job.role, args.tone)
        : prompts.followUp(args.job.company, args.job.role, args.tone);

    const withContext = `${prompt}\n\nCandidate context:\n${this.buildCandidateContext(args.candidate)}`;
    return this.generate(withContext);
  }

  async getHealth(): Promise<AiHealthStatus> {
    const configuredProvider = this.getProvider();

    if (configuredProvider === 'ollama') {
      const ollamaAvailable = await this.isOllamaAvailable();

      return {
        configuredProvider,
        activeProvider: ollamaAvailable ? 'ollama' : null,
        available: ollamaAvailable,
        model: this.ollamaModel,
        message: ollamaAvailable
          ? 'Using local Ollama inference.'
          : 'Ollama is not reachable. Start the local Ollama server.',
      };
    }

    if (configuredProvider === 'openai') {
      const hasOpenAiKey = this.hasOpenAiKey();

      return {
        configuredProvider,
        activeProvider: hasOpenAiKey ? 'openai' : null,
        available: hasOpenAiKey,
        model: this.openAiModel,
        message: hasOpenAiKey
          ? 'Using hosted OpenAI inference.'
          : 'OPENAI_API_KEY is not configured.',
      };
    }

    const ollamaAvailable = await this.isOllamaAvailable();
    const hasOpenAiKey = this.hasOpenAiKey();

    if (ollamaAvailable) {
      return {
        configuredProvider,
        activeProvider: 'ollama',
        available: true,
        model: this.ollamaModel,
        message: 'Auto mode selected local Ollama.',
      };
    }

    if (hasOpenAiKey) {
      return {
        configuredProvider,
        activeProvider: 'openai',
        available: true,
        model: this.openAiModel,
        message:
          'Auto mode will fall back to OpenAI because Ollama is unavailable.',
      };
    }

    return {
      configuredProvider,
      activeProvider: null,
      available: false,
      model: null,
      message: 'No AI provider is currently available.',
    };
  }

  private async generate(prompt: string) {
    const provider = this.getProvider();

    if (provider === 'ollama') {
      return this.generateWithOllama(prompt);
    }

    if (provider === 'openai') {
      return this.generateWithOpenAi(prompt);
    }

    try {
      return await this.generateWithOllama(prompt);
    } catch {
      return this.generateWithOpenAi(prompt);
    }
  }

  private async generateWithOpenAi(prompt: string) {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'OPENAI_API_KEY is not configured and no local AI provider is available.',
      );
    }

    try {
      const openai = new OpenAI({ apiKey });
      const response = await openai.chat.completions.create({
        model: this.openAiModel,
        messages: [
          {
            role: 'system',
            content: this.getSystemPrompt(),
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
      });

      return response.choices[0]?.message?.content?.trim() ?? '';
    } catch (error) {
      throw this.mapOpenAiError(error);
    }
  }

  private async generateWithOllama(prompt: string) {
    try {
      const response = await fetch(`${this.ollamaBaseUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.ollamaModel,
          prompt,
          system: this.getSystemPrompt(),
          stream: false,
        }),
      });

      if (!response.ok) {
        const message = await this.readResponseText(response);
        throw new ServiceUnavailableException(
          message ||
            'Ollama is unavailable. Make sure the local server is running.',
        );
      }

      const data = (await response.json()) as { response?: string };
      const content = data.response?.trim();

      if (!content) {
        throw new ServiceUnavailableException(
          'Ollama returned an empty response.',
        );
      }

      return content;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      throw new ServiceUnavailableException(
        'Local Ollama provider is unavailable. Start Ollama or switch AI_PROVIDER to openai.',
      );
    }
  }

  private getProvider(): AiProvider {
    const rawValue = process.env.AI_PROVIDER?.toLowerCase();

    if (rawValue === 'openai' || rawValue === 'ollama' || rawValue === 'auto') {
      return rawValue;
    }

    return 'ollama';
  }

  private hasOpenAiKey() {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }

  private async isOllamaAvailable() {
    try {
      const response = await fetch(`${this.ollamaBaseUrl}/api/tags`, {
        method: 'GET',
      });

      return response.ok;
    } catch {
      return false;
    }
  }

  private getSystemPrompt() {
    return 'You are JobCopilot, an assistant for job seekers. Be concise, specific, and practical. Do not add preambles.';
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

    const facts = [
      `Name: ${candidate.fullName ?? 'Unknown'}`,
      `Current role: ${candidate.currentDesignation ?? 'Unknown'}`,
      `Current company: ${candidate.currentCompany ?? 'Unknown'}`,
      `Location: ${candidate.location ?? 'Unknown'}`,
      `Experience months: ${candidate.totalExperienceMonths ?? 'Unknown'}`,
      `Preferred roles: ${(candidate.preferredRoles ?? []).join(', ') || 'Unknown'}`,
      `Preferred locations: ${(candidate.preferredLocations ?? []).join(', ') || 'Unknown'}`,
      `Summary: ${candidate.professionalSummary ?? 'Unknown'}`,
      `Skills: ${skills.join(', ') || 'Unknown'}`,
    ];

    return facts.join('\n');
  }

  private mapOpenAiError(error: unknown) {
    const status = this.readNumber(error, 'status');
    const code = this.readString(error, 'code');
    const type = this.readString(error, 'type');

    if (
      status === 429 ||
      code === 'insufficient_quota' ||
      type === 'insufficient_quota'
    ) {
      return new HttpException(
        'OpenAI quota has been exceeded. Switch AI_PROVIDER to ollama or update your OpenAI billing before using hosted AI features.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (status && status >= 500) {
      return new ServiceUnavailableException(
        'OpenAI is temporarily unavailable. Please try again in a moment.',
      );
    }

    return new ServiceUnavailableException(
      'AI generation is currently unavailable. Check the OpenAI configuration and try again.',
    );
  }

  private async readResponseText(response: Response) {
    try {
      const contentType = response.headers.get('content-type') || '';

      if (contentType.includes('application/json')) {
        const data = (await response.json()) as { error?: string };
        return data.error || '';
      }

      return await response.text();
    } catch {
      return '';
    }
  }

  private readString(error: unknown, key: string) {
    if (!error || typeof error !== 'object' || !(key in error)) {
      return undefined;
    }

    const value = (error as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : undefined;
  }

  private readNumber(error: unknown, key: string) {
    if (!error || typeof error !== 'object' || !(key in error)) {
      return undefined;
    }

    const value = (error as Record<string, unknown>)[key];
    return typeof value === 'number' ? value : undefined;
  }
}
