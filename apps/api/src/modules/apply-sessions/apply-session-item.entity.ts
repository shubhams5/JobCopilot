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

export type ApplySessionItemStatus =
  | 'Queued'
  | 'Skipped'
  | 'Filling'
  | 'Submitted'
  | 'PausedForQuestions'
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

  @Column()
  title: string;

  @Column()
  company: string;

  @Column({ default: 'Queued' })
  status: ApplySessionItemStatus;

  @Column({ type: 'int', nullable: true })
  fitScore?: number;

  @Column({ type: 'jsonb', default: [] })
  fields: AutomationFieldResult[];

  @Column({ type: 'jsonb', default: [] })
  questions: ApplySessionQuestionResult[];

  @Column({ nullable: true })
  screenshotPath?: string;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
