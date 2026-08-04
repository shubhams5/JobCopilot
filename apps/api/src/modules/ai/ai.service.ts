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

export type AiProvider = 'auto' | 'openrouter' | 'ollama' | 'openai';

export type AiActiveProvider = 'openrouter' | 'ollama' | 'openai';

type AiHealthStatus = {
  configuredProvider: AiProvider;
  activeProvider: AiActiveProvider | null;
  available: boolean;
  model: string | null;
  message: string;
};

type GenerateResult = {
  text: string;
  provider: AiActiveProvider;
};

@Injectable()
export class AiService {
  constructor(
    private readonly candidateMemoryService: CandidateMemoryService,
  ) {}

  private readonly openAiModel = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
  private readonly openRouterModel =
    process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini';
  private readonly openRouterBaseUrl =
    process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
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
    return this.generateText(prompt);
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
    return this.generateText(prompt);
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
    return this.generateText(withContext);
  }

  async generateText(prompt: string): Promise<string> {
    const result = await this.generateWithProvider(prompt);
    return result.text;
  }

  async generateJson(prompt: string): Promise<GenerateResult> {
    const jsonPrompt = `${prompt}\n\nReturn ONLY valid JSON. No markdown fences. No commentary.`;
    const result = await this.generateWithProvider(jsonPrompt);
    return {
      provider: result.provider,
      text: stripMarkdownFences(result.text),
    };
  }

  async getHealth(): Promise<AiHealthStatus> {
    const configuredProvider = this.getProvider();

    if (configuredProvider === 'openrouter') {
      const hasKey = this.hasOpenRouterKey();
      return {
        configuredProvider,
        activeProvider: hasKey ? 'openrouter' : null,
        available: hasKey,
        model: this.openRouterModel,
        message: hasKey
          ? 'Using OpenRouter inference.'
          : 'OPENROUTER_API_KEY is not configured.',
      };
    }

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

    if (this.hasOpenRouterKey()) {
      return {
        configuredProvider,
        activeProvider: 'openrouter',
        available: true,
        model: this.openRouterModel,
        message: 'Auto mode selected OpenRouter.',
      };
    }

    const ollamaAvailable = await this.isOllamaAvailable();
    if (ollamaAvailable) {
      return {
        configuredProvider,
        activeProvider: 'ollama',
        available: true,
        model: this.ollamaModel,
        message:
          'Auto mode selected Ollama because OpenRouter is unavailable.',
      };
    }

    if (this.hasOpenAiKey()) {
      return {
        configuredProvider,
        activeProvider: 'openai',
        available: true,
        model: this.openAiModel,
        message:
          'Auto mode will fall back to OpenAI because OpenRouter and Ollama are unavailable.',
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

  private async generateWithProvider(prompt: string): Promise<GenerateResult> {
    const provider = this.getProvider();

    if (provider === 'openrouter') {
      return {
        provider: 'openrouter',
        text: await this.generateWithOpenRouter(prompt),
      };
    }

    if (provider === 'ollama') {
      return {
        provider: 'ollama',
        text: await this.generateWithOllama(prompt),
      };
    }

    if (provider === 'openai') {
      return {
        provider: 'openai',
        text: await this.generateWithOpenAi(prompt),
      };
    }

    // auto: openrouter → ollama → openai
    const errors: string[] = [];

    if (this.hasOpenRouterKey()) {
      try {
        return {
          provider: 'openrouter',
          text: await this.generateWithOpenRouter(prompt),
        };
      } catch (error) {
        errors.push(readErrorMessage(error));
      }
    }

    try {
      return {
        provider: 'ollama',
        text: await this.generateWithOllama(prompt),
      };
    } catch (error) {
      errors.push(readErrorMessage(error));
    }

    if (this.hasOpenAiKey()) {
      try {
        return {
          provider: 'openai',
          text: await this.generateWithOpenAi(prompt),
        };
      } catch (error) {
        errors.push(readErrorMessage(error));
      }
    }

    throw new ServiceUnavailableException(
      `No AI provider succeeded. ${errors.filter(Boolean).join(' | ') || 'Configure OPENROUTER_API_KEY, Ollama, or OPENAI_API_KEY.'}`,
    );
  }

  private async generateWithOpenRouter(prompt: string) {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'OPENROUTER_API_KEY is not configured.',
      );
    }

    try {
      const client = new OpenAI({
        apiKey,
        baseURL: this.openRouterBaseUrl,
        defaultHeaders: {
          'HTTP-Referer':
            process.env.OPENROUTER_HTTP_REFERER || 'https://jobcopilot.local',
          'X-Title': process.env.OPENROUTER_APP_TITLE || 'JobCopilot',
        },
      });

      const response = await client.chat.completions.create({
        model: this.openRouterModel,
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
      throw this.mapOpenAiError(error, 'OpenRouter');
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
      throw this.mapOpenAiError(error, 'OpenAI');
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
        'Local Ollama provider is unavailable. Start Ollama or configure OPENROUTER_API_KEY.',
      );
    }
  }

  private getProvider(): AiProvider {
    const rawValue = process.env.AI_PROVIDER?.toLowerCase();

    if (
      rawValue === 'openai' ||
      rawValue === 'ollama' ||
      rawValue === 'openrouter' ||
      rawValue === 'auto'
    ) {
      return rawValue;
    }

    return 'openrouter';
  }

  private hasOpenAiKey() {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }

  private hasOpenRouterKey() {
    return Boolean(process.env.OPENROUTER_API_KEY?.trim());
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

  private mapOpenAiError(error: unknown, label: string) {
    const status = this.readNumber(error, 'status');
    const code = this.readString(error, 'code');
    const type = this.readString(error, 'type');

    if (
      status === 429 ||
      code === 'insufficient_quota' ||
      type === 'insufficient_quota'
    ) {
      return new HttpException(
        `${label} quota has been exceeded. Switch AI_PROVIDER or update billing before using hosted AI features.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (status && status >= 500) {
      return new ServiceUnavailableException(
        `${label} is temporarily unavailable. Please try again in a moment.`,
      );
    }

    return new ServiceUnavailableException(
      `AI generation via ${label} is currently unavailable. Check configuration and try again.`,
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

function stripMarkdownFences(text: string) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function readErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  return 'Unknown AI error';
}
