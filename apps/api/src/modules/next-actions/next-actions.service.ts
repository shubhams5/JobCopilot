import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { FollowupEntity } from '../followups/followup.entity';
import { RecruiterResponseEntity } from '../recruiter-responses/recruiter-response.entity';
import {
  NextActionApplicationContext,
  NextActionFollowupContext,
  NextActionResponseContext,
  NextActionSuggestion,
} from './next-actions.types';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class NextActionsService {
  constructor(
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    @InjectRepository(FollowupEntity)
    private readonly followupsRepository: Repository<FollowupEntity>,
    @InjectRepository(RecruiterResponseEntity)
    private readonly recruiterResponsesRepository: Repository<RecruiterResponseEntity>,
  ) {}

  async findAll() {
    const applications = await this.applicationsRepository.find({
      order: { company: 'ASC', role: 'ASC' },
    });

    const [followups, responses] = await Promise.all([
      this.followupsRepository.find({
        relations: { application: true },
        order: { scheduledAt: 'DESC' },
      }),
      this.recruiterResponsesRepository.find({
        relations: { application: true },
        order: { receivedAt: 'DESC' },
      }),
    ]);

    const followupsByApplication = groupBy(followups, (item) => item.application.id);
    const responsesByApplication = groupBy(
      responses,
      (item) => item.application.id,
    );

    return applications
      .map((application) =>
        this.suggestForApplication(
          toApplicationContext(application),
          (followupsByApplication.get(application.id) ?? []).map(toFollowupContext),
          (responsesByApplication.get(application.id) ?? []).map(toResponseContext),
        ),
      )
      .sort((left, right) => left.priority - right.priority);
  }

  async findForApplication(applicationId: string) {
    const application = await this.applicationsRepository.findOne({
      where: { id: applicationId },
    });

    if (!application) {
      throw new NotFoundException(`Application ${applicationId} not found`);
    }

    const [followups, responses] = await Promise.all([
      this.followupsRepository.find({
        where: { application: { id: applicationId } },
        order: { scheduledAt: 'DESC' },
      }),
      this.recruiterResponsesRepository.find({
        where: { application: { id: applicationId } },
        order: { receivedAt: 'DESC' },
      }),
    ]);

    return this.suggestForApplication(
      toApplicationContext(application),
      followups.map(toFollowupContext),
      responses.map(toResponseContext),
    );
  }

  suggestForApplication(
    application: NextActionApplicationContext,
    followups: NextActionFollowupContext[],
    responses: NextActionResponseContext[],
    now = new Date(),
  ): NextActionSuggestion {
    const latestResponse = responses[0] ?? null;
    const pendingFollowup =
      followups.find(
        (followup) =>
          followup.status === 'Scheduled' && followup.scheduledAt > now,
      ) ?? null;
    const latestSentFollowup =
      followups.find((followup) => followup.status === 'Sent') ?? null;
    const daysSinceLatestResponse = latestResponse
      ? daysBetween(latestResponse.receivedAt, now)
      : null;
    const daysSinceLatestSentFollowup = latestSentFollowup
      ? daysBetween(latestSentFollowup.scheduledAt, now)
      : null;

    if (
      application.status === ApplicationStatus.REJECTED ||
      latestResponse?.outcome === 'Rejection'
    ) {
      return buildSuggestion(application, {
        action: 'Archive rejection',
        priority: 10,
        explanation:
          'This opportunity is closed. Archive your notes and focus on active applications.',
        signals: [
          {
            source: 'application.status',
            detail: application.status,
          },
          ...(latestResponse
            ? [
                {
                  source: 'recruiter_response.outcome',
                  detail: latestResponse.outcome,
                },
              ]
            : []),
        ],
      });
    }

    if (
      application.status === ApplicationStatus.OFFER ||
      latestResponse?.outcome === 'Offer' ||
      latestResponse?.outcome === 'Negotiation'
    ) {
      return buildSuggestion(application, {
        action: 'Negotiate offer',
        priority: 20,
        explanation:
          'An offer is on the table. Review compensation, benefits, and prepare your response.',
        signals: [
          {
            source: 'application.status',
            detail: application.status,
          },
          ...(latestResponse
            ? [
                {
                  source: 'recruiter_response.outcome',
                  detail: latestResponse.outcome,
                },
              ]
            : []),
        ],
      });
    }

    if (
      application.status === ApplicationStatus.INTERVIEW ||
      latestResponse?.outcome === 'Interview scheduled'
    ) {
      if (
        application.status === ApplicationStatus.INTERVIEW &&
        latestResponse &&
        daysSinceLatestResponse !== null &&
        daysSinceLatestResponse <= 3 &&
        ['Phone', 'In person'].includes(latestResponse.responseType)
      ) {
        return buildSuggestion(application, {
          action: 'Send thank-you email',
          priority: 35,
          explanation:
            'A recent interview touchpoint was logged. Send a concise thank-you note while the conversation is fresh.',
          signals: [
            {
              source: 'application.status',
              detail: application.status,
            },
            {
              source: 'recruiter_response.responseType',
              detail: latestResponse.responseType,
            },
            {
              source: 'recruiter_response.receivedAt',
              detail: latestResponse.receivedAt.toISOString(),
            },
          ],
        });
      }

      return buildSuggestion(application, {
        action: 'Prepare for interview',
        priority: 30,
        explanation:
          'Interview activity is underway. Review the role, company, and your talking points.',
        signals: [
          {
            source: 'application.status',
            detail: application.status,
          },
          ...(latestResponse
            ? [
                {
                  source: 'recruiter_response.outcome',
                  detail: latestResponse.outcome,
                },
              ]
            : []),
        ],
      });
    }

    if (
      pendingFollowup ||
      (latestSentFollowup &&
        daysSinceLatestSentFollowup !== null &&
        daysSinceLatestSentFollowup <= 7 &&
        (!latestResponse ||
          latestResponse.receivedAt < latestSentFollowup.scheduledAt))
    ) {
      return buildSuggestion(application, {
        action: 'Wait',
        priority: 50,
        explanation:
          'You already reached out recently. Give the recruiter a little more time before nudging again.',
        signals: [
          ...(pendingFollowup
            ? [
                {
                  source: 'followup.status',
                  detail: `Scheduled for ${pendingFollowup.scheduledAt.toISOString()}`,
                },
              ]
            : []),
          ...(latestSentFollowup
            ? [
                {
                  source: 'followup.lastSentAt',
                  detail: latestSentFollowup.scheduledAt.toISOString(),
                },
              ]
            : []),
          ...(latestResponse
            ? [
                {
                  source: 'recruiter_response.receivedAt',
                  detail: latestResponse.receivedAt.toISOString(),
                },
              ]
            : [
                {
                  source: 'recruiter_response',
                  detail: 'No recruiter response logged yet',
                },
              ]),
        ],
      });
    }

    if (
      latestResponse &&
      daysSinceLatestResponse !== null &&
      daysSinceLatestResponse <= 3 &&
      ['Positive', 'Request for info'].includes(latestResponse.outcome)
    ) {
      return buildSuggestion(application, {
        action: 'Wait',
        priority: 55,
        explanation:
          'The recruiter responded recently. Wait for the next step before sending another message.',
        signals: [
          {
            source: 'recruiter_response.outcome',
            detail: latestResponse.outcome,
          },
          {
            source: 'recruiter_response.receivedAt',
            detail: latestResponse.receivedAt.toISOString(),
          },
        ],
      });
    }

    return buildSuggestion(application, {
      action: 'Follow up',
      priority: 60,
      explanation:
        'This application has no recent recruiter movement. Schedule or send a follow-up to stay visible.',
      signals: [
        {
          source: 'application.status',
          detail: application.status,
        },
        ...(latestResponse
          ? [
              {
                source: 'recruiter_response.receivedAt',
                detail: latestResponse.receivedAt.toISOString(),
              },
            ]
          : [
              {
                source: 'recruiter_response',
                detail: 'No recruiter response logged',
              },
            ]),
        ...(pendingFollowup
          ? []
          : [
              {
                source: 'followup',
                detail: 'No upcoming follow-up scheduled',
              },
            ]),
      ],
    });
  }
}

function buildSuggestion(
  application: NextActionApplicationContext,
  suggestion: Omit<NextActionSuggestion, 'applicationId' | 'company' | 'role'>,
): NextActionSuggestion {
  return {
    applicationId: application.id,
    company: application.company,
    role: application.role,
    ...suggestion,
  };
}

function toApplicationContext(
  application: ApplicationEntity,
): NextActionApplicationContext {
  return {
    id: application.id,
    company: application.company,
    role: application.role,
    status: application.status,
  };
}

function toFollowupContext(followup: FollowupEntity): NextActionFollowupContext {
  return {
    status: followup.status,
    scheduledAt: followup.scheduledAt,
  };
}

function toResponseContext(
  response: RecruiterResponseEntity,
): NextActionResponseContext {
  return {
    outcome: response.outcome,
    responseType: response.responseType,
    receivedAt: response.receivedAt,
  };
}

function groupBy<T>(
  items: T[],
  getKey: (item: T) => string,
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();

  for (const item of items) {
    const key = getKey(item);
    const bucket = grouped.get(key) ?? [];
    bucket.push(item);
    grouped.set(key, bucket);
  }

  return grouped;
}

function daysBetween(from: Date, to: Date) {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}
