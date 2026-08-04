import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export type ApplyProgressEvent = {
  type: 'step' | 'field' | 'suggestion' | 'status' | 'log' | 'done' | 'error';
  step?: string;
  currentFieldId?: string;
  percent?: number;
  message: string;
  status?: string;
  payload?: unknown;
  timestamp: string;
};

@Injectable()
export class ApplyProgressHub {
  private readonly streams = new Map<string, Subject<ApplyProgressEvent>>();

  emit(
    sessionId: string,
    event: Omit<ApplyProgressEvent, 'timestamp'> & { timestamp?: string },
  ) {
    const subject = this.ensure(sessionId);
    subject.next({
      ...event,
      timestamp: event.timestamp ?? new Date().toISOString(),
    });
  }

  stream(sessionId: string) {
    return this.ensure(sessionId).asObservable();
  }

  complete(sessionId: string) {
    const subject = this.streams.get(sessionId);
    if (!subject) {
      return;
    }
    subject.complete();
    this.streams.delete(sessionId);
  }

  private ensure(sessionId: string) {
    let subject = this.streams.get(sessionId);
    if (!subject) {
      subject = new Subject<ApplyProgressEvent>();
      this.streams.set(sessionId, subject);
    }
    return subject;
  }
}
