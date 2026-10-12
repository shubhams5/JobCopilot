import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { AutomationFieldResult } from '../application-automation/automation-run.entity';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';
import { ApplySessionEntity } from './apply-session.entity';
import {
  ApplyAiSuggestion,
  ApplyFieldAnswer,
  ApplyFormState,
  ApplyItemProgress,
  ApplyResumeSelection,
} from './form-engine/normalized-field';

export type ApplySessionItemStatus =
  | 'Queued'
  | 'Skipped'
  | 'Filling'
  | 'Submitted'
  | 'PausedForQuestions'
  | 'AwaitingConfirmation'
  | 'AwaitingReview'
  | 'Failed';

export type ApplySessionQuestionResult = {
  prompt: string;
  answer?: string;
  status: 'answered' | 'unanswered';
};

@Entity('apply_session_items')
export class ApplySessionItemEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => ApplySessionEntity, (session) => session.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  session: ApplySessionEntity;

  @ManyToOne(() => JobLeadEntity, { nullable: true, onDelete: 'SET NULL' })
  jobLead?: JobLeadEntity | null;

  @ManyToOne(() => ApplicationEntity, { nullable: true, onDelete: 'SET NULL' })
  application?: ApplicationEntity | null;

  @Column({ type: 'text' })
  externalUrl: string;

  @Column({ type: 'varchar' })
  title: string;

  @Column({ type: 'varchar' })
  company: string;

  @Column({ type: 'varchar', default: 'Queued' })
  status: ApplySessionItemStatus;

  @Column({ type: 'int', nullable: true })
  fitScore?: number;

  @Column({ type: 'jsonb', default: [] })
  fields: AutomationFieldResult[];

  @Column({ type: 'jsonb', default: [] })
  questions: ApplySessionQuestionResult[];

  @Column({ type: 'jsonb', nullable: true })
  formState?: ApplyFormState | null;

  @Column({ type: 'jsonb', default: [] })
  answers: ApplyFieldAnswer[];

  @Column({ type: 'jsonb', default: [] })
  aiSuggestions: ApplyAiSuggestion[];

  @Column({ type: 'jsonb', nullable: true })
  progress?: ApplyItemProgress | null;

  @Column({ type: 'jsonb', default: [] })
  browserLog: Array<{ level: string; message: string; timestamp: string }>;

  @Column({ type: 'jsonb', nullable: true })
  resume?: ApplyResumeSelection | null;

  @Column({ type: 'text', nullable: true })
  coverLetter?: string | null;

  @Column({ type: 'varchar', nullable: true })
  screenshotPath?: string;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
