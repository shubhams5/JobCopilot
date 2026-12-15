import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { Repository } from 'typeorm';
import { AiService } from '../ai/ai.service';
import { ApplicationsService } from '../applications/applications.service';
import { AiFieldMapperService } from '../apply-sessions/ai-field-mapper.service';
import { ApplyProgressHub } from '../apply-sessions/apply-progress.hub';
import { ApplySessionEntity } from '../apply-sessions/apply-session.entity';
import { ApplySessionItemEntity } from '../apply-sessions/apply-session-item.entity';
import { createApplyLog } from '../apply-sessions/job-apply-adapter';
import { ApplyFieldAnswer } from '../apply-sessions/form-engine/normalized-field';
import { CoverLetterService } from '../apply-sessions/cover-letter.service';
import { CandidateMemoryService } from '../candidate-memory/candidate-memory.service';
import { JdAnalysisService } from '../jd-analysis/jd-analysis.service';
import { JobLeadsService } from '../job-discovery/job-leads.service';
import { JobLeadSource } from '../job-discovery/job-lead.entity';
import {
  ExtensionAssistFieldsDto,
  ExtensionAssistSessionDto,
  ExtensionConfirmFillDto,
  ExtensionJobDto,
  ExtensionMapFieldsDto,
  ExtensionSaveJobDto,
  ExtensionSummarizeDto,
  ExtensionResolveAnswersDto,
  ExtensionTrackDto,
} from './extension.dto';

@Injectable()
export class ExtensionService {
  constructor(
    private readonly jdAnalysisService: JdAnalysisService,
    private readonly aiService: AiService,
    private readonly fieldMapper: AiFieldMapperService,
    private readonly jobLeadsService: JobLeadsService,
    private readonly applicationsService: ApplicationsService,
    private readonly coverLetterService: CoverLetterService,
    private readonly candidateMemoryService: CandidateMemoryService,
    private readonly progressHub: ApplyProgressHub,
    @InjectRepository(ApplySessionEntity)
    private readonly sessionsRepository: Repository<ApplySessionEntity>,
    @InjectRepository(ApplySessionItemEntity)
    private readonly itemsRepository: Repository<ApplySessionItemEntity>,
  ) {}

  health() {
    return {
      ok: true,
      message: 'JobCopilot extension API is ready',
    };
  }

  async analyze(dto: ExtensionJobDto) {
    const analysis = await this.jdAnalysisService.analyze(dto);
    const structured = analysis.structured as
      | {
          summary?: string;
          missingSkills?: string[];
          strengths?: string[];
        }
      | null
      | undefined;
    return {
      id: analysis.id,
      fitScore: analysis.fitScore,
      recommendation: analysis.recommendation,
      missingSkills: structured?.missingSkills ?? [],
      strengths: structured?.strengths ?? [],
      summary: analysis.humanReadableSummary ?? structured?.summary,
      extracted: structured,
    };
  }

  async fitScore(dto: ExtensionJobDto) {
    const analysis = await this.jdAnalysisService.analyze(dto);
    const structured = analysis.structured as
      | { missingSkills?: string[]; strengths?: string[] }
      | null
      | undefined;
    return {
      id: analysis.id,
      fitScore: analysis.fitScore,
      recommendation: analysis.recommendation,
      missingSkills: structured?.missingSkills ?? [],
      strengths: structured?.strengths ?? [],
    };
  }

  async summarize(dto: ExtensionSummarizeDto) {
    const summary = await this.aiService.summarizeJob(dto.description);
    return { summary: typeof summary === 'string' ? summary : String(summary) };
  }

  async mapFields(dto: ExtensionMapFieldsDto) {
    const mapped = await this.fieldMapper.mapFields(dto.fields);
    let coverLetter = mapped.coverLetter;
    if (mapped.coverLetterRequired && !coverLetter?.trim()) {
      coverLetter =
        (await this.coverLetterService.generate({
          jobTitle: undefined,
          companyName: undefined,
          jobDescription: undefined,
          required: true,
        })) || null;
    }
    const answers = this.withCoverLetterAnswers(
      mapped.answers,
      dto.fields,
      mapped.coverLetterFieldIds,
      coverLetter,
    );
    return {
      answers: answers.map((answer) => ({
        ...answer,
        confidence: confidenceFor(answer.source),
      })),
      aiSuggestions: mapped.aiSuggestions.map((suggestion) => ({
        ...suggestion,
        confidence: 0.65,
      })),
      coverLetterRequired: mapped.coverLetterRequired,
      coverLetter,
    };
  }

  async saveJob(dto: ExtensionSaveJobDto) {
    const source = mapSiteToJobLeadSource(dto.site);
    return this.jobLeadsService.create({
      source,
      title: dto.title,
      company: dto.company,
      url: dto.url,
      location: dto.location,
      description: dto.description,
      metadata: {
        via: 'extension',
        site: dto.site ?? null,
      },
    });
  }

  async track(dto: ExtensionTrackDto) {
    const statusMap: Record<string, ApplicationStatus> = {
      Applied: ApplicationStatus.APPLIED,
      HR: ApplicationStatus.HR,
      Interview: ApplicationStatus.INTERVIEW,
      Offer: ApplicationStatus.OFFER,
      Rejected: ApplicationStatus.REJECTED,
    };
    const notes = [
      dto.notes ?? 'Tracked from JobCopilot extension after explicit submission confirmation',
      'Recorded only after the user confirmed submission. Filling fields does not submit.',
      dto.portal ? `Portal: ${dto.portal}` : null,
      dto.jobLink ? `URL: ${dto.jobLink}` : null,
      dto.resumeVersion ? `Resume: ${dto.resumeVersion}` : null,
      `Applied on: ${dto.appliedOn ?? new Date().toISOString().slice(0, 10)}`,
    ]
      .filter(Boolean)
      .join('\n');
    const status = statusMap[dto.status ?? 'Applied'] ?? ApplicationStatus.APPLIED;
    const existing = await this.applicationsService.findExistingApplication({
      company: dto.company,
      role: dto.role,
      jobLink: dto.jobLink,
    });
    if (existing) {
      return this.applicationsService.update(existing.id, {
        status,
        jobLink: dto.jobLink,
        notes,
      });
    }

    return this.applicationsService.create({
      company: dto.company,
      role: dto.role,
      jobLink: dto.jobLink,
      status,
      notes,
    });
  }

  async resolveAnswers(dto: ExtensionResolveAnswersDto) {
    const answers = await this.candidateMemoryService.resolveQuestions(
      dto.questions,
    );
    return { answers };
  }

  async createAssistSession(dto: ExtensionAssistSessionDto) {
    const existing = await this.sessionsRepository
      .createQueryBuilder('session')
      .where("session.criteria ->> 'executionMode' = :mode", {
        mode: 'extension',
      })
      .andWhere("session.criteria ->> 'jobUrl' = :jobUrl", {
        jobUrl: dto.jobUrl,
      })
      .andWhere('session.status IN (:...statuses)', {
        statuses: ['Running', 'Paused'],
      })
      .orderBy('session.createdAt', 'DESC')
      .getOne();
    if (existing) {
      const item = await this.requireItem(existing.id);
      return this.toAssistView(existing, item);
    }

    const session = this.sessionsRepository.create({
      source: dto.source,
      status: 'Running',
      criteria: {
        mode: 'direct',
        jobUrl: dto.jobUrl,
        limit: 1,
        relevanceMode: 'search_only',
        minFitScore: 0,
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        jobDescription: dto.jobDescription,
        executionMode: 'extension',
      },
      profile: {},
      answerBank: {},
      resume: null,
      coverLetter: null,
      autoFollowup: null,
      stats: {
        discovered: 1,
        skipped: 0,
        applied: 0,
        paused: 0,
        failed: 0,
      },
      logs: [
        createApplyLog(
          'info',
          `Extension assist session created for ${dto.jobUrl}`,
        ),
      ],
    });
    const saved = await this.sessionsRepository.save(session);

    const item = this.itemsRepository.create({
      session: saved,
      externalUrl: dto.jobUrl,
      title: dto.jobTitle?.trim() || 'Application',
      company: dto.companyName?.trim() || 'Unknown company',
      status: 'Queued',
      fields: [],
      questions: [],
      answers: [],
      aiSuggestions: [],
      browserLog: [],
      progress: {
        step: 'WaitingForFields',
        percent: 10,
        message: 'Waiting for extension form detection',
      },
      notes: 'naukriCluster=extension',
    });
    const savedItem = await this.itemsRepository.save(item);

    this.progressHub.emit(saved.id, {
      type: 'status',
      status: 'Running',
      message: 'Extension assist session ready',
    });

    return this.toAssistView(saved, savedItem);
  }

  async ingestFields(sessionId: string, dto: ExtensionAssistFieldsDto) {
    const session = await this.requireExtensionSession(sessionId);
    const item = await this.requireItem(sessionId);
    const wasAwaitingReview = item.status === 'AwaitingReview';

    const mapped = await this.fieldMapper.mapFields(dto.fields);
    let coverLetter = mapped.coverLetter?.trim() || session.coverLetter || null;
    if (mapped.coverLetterRequired && !coverLetter?.trim()) {
      coverLetter =
        (await this.coverLetterService.generate({
          jobTitle: session.criteria.jobTitle,
          companyName: session.criteria.companyName,
          jobDescription: session.criteria.jobDescription,
          required: true,
          existing: session.coverLetter ?? undefined,
        })) || coverLetter;
    }
    if (coverLetter) {
      session.coverLetter = coverLetter;
    }

    const answers = this.withCoverLetterAnswers(
      mapped.answers,
      dto.fields,
      mapped.coverLetterFieldIds,
      coverLetter,
    );

    item.formState = {
      fields: dto.fields,
      coverLetterRequired: mapped.coverLetterRequired,
      detectedAt: new Date().toISOString(),
    };
    item.answers = answers.map((answer) => ({
      ...answer,
    }));
    item.aiSuggestions = mapped.aiSuggestions;
    item.status = 'AwaitingReview';
    item.progress = {
      step: 'AwaitingReview',
      percent: 70,
      message: 'Waiting for review…',
    };
    session.status = 'Paused';
    session.logs = [
      ...session.logs,
      createApplyLog(
        'info',
        `Extension mapped ${answers.length} answers (${mapped.aiSuggestions.length} AI)`,
      ),
    ];
    session.stats = {
      ...session.stats,
      paused: session.stats.paused + (wasAwaitingReview ? 0 : 1),
    };

    await this.itemsRepository.save(item);
    await this.sessionsRepository.save(session);

    this.progressHub.emit(session.id, {
      type: 'suggestion',
      message: 'Field suggestions ready for review',
      percent: 70,
    });

    const candidate = await this.candidateMemoryService.getCandidate();
    return {
      answers: answers.map((answer) => ({
        ...answer,
        confidence: answer.confidence ?? confidenceFor(answer.source),
      })),
      aiSuggestions: mapped.aiSuggestions.map((suggestion) => ({
        ...suggestion,
        confidence: 0.45,
      })),
      coverLetterRequired: mapped.coverLetterRequired,
      coverLetter,
      resumeFileId: candidate.resumeFileId ?? null,
      resumePath: null,
      resumeVersion: candidate.resumeVersion,
      resumeVerified: candidate.factProvenance?.resumeVerified === true,
    };
  }

  async getAssistSession(sessionId: string) {
    const session = await this.requireExtensionSession(sessionId);
    const item = await this.requireItem(sessionId);
    return this.toAssistView(session, item);
  }

  async confirmFill(sessionId: string, dto: ExtensionConfirmFillDto) {
    const session = await this.requireExtensionSession(sessionId);
    const item = await this.requireItem(sessionId);

    if (!dto.answers?.length) {
      throw new BadRequestException('answers are required');
    }

    if (item.status === 'AwaitingReview') {
      session.stats = {
        ...session.stats,
        paused: Math.max(0, session.stats.paused - 1),
      };
    }
    item.answers = dto.answers.map((answer) => ({
      ...answer,
      source: answer.source === 'user' ? 'user' : answer.source,
    }));
    if (dto.coverLetter !== undefined) {
      item.coverLetter = dto.coverLetter;
      session.coverLetter = dto.coverLetter;
    }
    item.status = 'Filling';
    item.progress = {
      step: 'ReadyToFill',
      percent: 90,
      message: 'Confirmed — extension will fill fields (no auto-submit)',
    };
    item.notes = 'readyToFill=true';
    session.status = 'Running';
    session.logs = [
      ...session.logs,
      createApplyLog(
        'info',
        'User confirmed fill answers for extension assist',
      ),
    ];

    const conflicts: Array<{ question: string; existing: string }> = [];
    const candidate = await this.candidateMemoryService.getCandidate();
    for (const answer of dto.answers) {
      const value = answer.value?.trim();
      if (!value) continue;
      if (answer.remember === false) continue;
      if (/cover\s*letter|resume|curriculum/i.test(answer.label)) continue;
      const saved = await this.candidateMemoryService.saveScreeningAnswer({
        question: answer.label,
        answer: value,
        overwrite: dto.overwriteConflicts === true,
      });
      if (saved.conflict) {
        conflicts.push({
          question: saved.question,
          existing: saved.existingAnswer ?? '',
        });
      }
    }

    await this.itemsRepository.save(item);
    await this.sessionsRepository.save(session);

    this.progressHub.emit(session.id, {
      type: 'status',
      status: 'Running',
      message: 'Ready to fill in browser',
      percent: 90,
    });

    return {
      readyToFill: true,
      answers: item.answers,
      conflicts,
      coverLetter: item.coverLetter ?? session.coverLetter,
      resumeFileId: candidate.resumeFileId ?? null,
      resumePath: null,
      resumeVersion: candidate.resumeVersion ?? null,
    };
  }

  private toAssistView(
    session: ApplySessionEntity,
    item: ApplySessionItemEntity,
  ) {
    const progress = [
      {
        id: 'session',
        label: 'Assist session started',
        status: 'done' as const,
      },
      {
        id: 'detect',
        label: item.formState?.fields?.length
          ? `Detected ${item.formState.fields.length} fields`
          : 'Detect application form',
        status: item.formState?.fields?.length
          ? ('done' as const)
          : ('pending' as const),
      },
      {
        id: 'map',
        label: 'Map answers from Candidate Memory / AI',
        status: item.answers?.length ? ('done' as const) : ('pending' as const),
      },
      {
        id: 'review',
        label:
          item.status === 'AwaitingReview'
            ? 'Waiting for review…'
            : item.notes?.includes('readyToFill')
              ? 'Review confirmed'
              : 'Waiting for review…',
        status:
          item.status === 'AwaitingReview'
            ? ('waiting' as const)
            : item.notes?.includes('readyToFill')
              ? ('done' as const)
              : ('pending' as const),
      },
    ];

    return {
      id: session.id,
      status: session.status,
      progress,
      answers: (item.answers ?? []).map((answer) => ({
        ...answer,
        confidence: answer.confidence ?? confidenceFor(answer.source),
      })),
      aiSuggestions: item.aiSuggestions ?? [],
      coverLetter: item.coverLetter ?? session.coverLetter,
      resumePath: item.resume?.path ?? session.resume?.path ?? null,
      itemId: item.id,
      readyToFill: Boolean(item.notes?.includes('readyToFill=true')),
    };
  }

  private withCoverLetterAnswers(
    answers: ApplyFieldAnswer[],
    fields: Array<{ id: string; label: string; type?: string }>,
    coverLetterFieldIds: string[],
    coverLetter: string | null,
  ) {
    if (!coverLetterFieldIds.length || !coverLetter?.trim()) {
      return answers;
    }
    const byId = new Map(answers.map((row) => [row.fieldId, row]));
    for (const fieldId of coverLetterFieldIds) {
      const field = fields.find((item) => item.id === fieldId);
      byId.set(fieldId, {
        fieldId,
        label: field?.label || 'Cover letter',
        value: coverLetter.trim(),
        source: 'ai',
      });
    }
    return Array.from(byId.values());
  }

  private async requireExtensionSession(id: string) {
    const session = await this.sessionsRepository.findOne({ where: { id } });
    if (!session) {
      throw new NotFoundException(`Apply session ${id} not found`);
    }
    if (session.criteria.executionMode !== 'extension') {
      throw new BadRequestException(
        'Session is not an extension assist session',
      );
    }
    return session;
  }

  private async requireItem(sessionId: string) {
    const items = await this.itemsRepository.find({
      where: { session: { id: sessionId } },
      order: { createdAt: 'ASC' },
      take: 1,
    });
    const item = items[0];
    if (!item) {
      throw new NotFoundException('Assist session item not found');
    }
    return item;
  }
}

function confidenceFor(source: string): number {
  if (source === 'memory' || source === 'lexicon') return 0.92;
  if (source === 'user') return 1;
  return 0.65;
}

function mapSiteToJobLeadSource(site?: string): JobLeadSource {
  const value = (site ?? '').toLowerCase();
  if (value === 'linkedin') return 'linkedin';
  if (value === 'naukri') return 'naukri';
  if (value === 'indeed') return 'indeed';
  return 'manual';
}
