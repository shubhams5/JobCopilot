import { ApplicationStatus } from '@jobcopilot/dtos';
import { NextActionsService } from './next-actions.service';

describe('NextActionsService', () => {
  const service = new NextActionsService(
    {} as never,
    {} as never,
    {} as never,
  );

  const application = {
    id: 'application-1',
    company: 'Acme',
    role: 'Backend Engineer',
    status: ApplicationStatus.APPLIED,
  };

  it('suggests archiving when the application is rejected', () => {
    const suggestion = service.suggestForApplication(
      { ...application, status: ApplicationStatus.REJECTED },
      [],
      [],
    );

    expect(suggestion.action).toBe('Archive rejection');
    expect(suggestion.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: 'application.status',
          detail: ApplicationStatus.REJECTED,
        }),
      ]),
    );
  });

  it('suggests negotiating when an offer response is logged', () => {
    const suggestion = service.suggestForApplication(
      application,
      [],
      [
        {
          outcome: 'Offer',
          responseType: 'Email',
          receivedAt: new Date('2026-06-28T10:00:00.000Z'),
        },
      ],
    );

    expect(suggestion.action).toBe('Negotiate offer');
  });

  it('suggests waiting when a follow-up is already scheduled', () => {
    const suggestion = service.suggestForApplication(
      application,
      [
        {
          status: 'Scheduled',
          scheduledAt: new Date('2026-07-05T10:00:00.000Z'),
        },
      ],
      [],
      new Date('2026-06-30T10:00:00.000Z'),
    );

    expect(suggestion.action).toBe('Wait');
    expect(suggestion.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'followup.status' }),
      ]),
    );
  });

  it('suggests follow up when there is no recent recruiter activity', () => {
    const suggestion = service.suggestForApplication(
      application,
      [],
      [],
    );

    expect(suggestion.action).toBe('Follow up');
    expect(suggestion.explanation).toContain('no recent recruiter movement');
  });
});
