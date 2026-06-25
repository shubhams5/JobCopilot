import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';

export type AutomationRunStatus =
  | 'Pending'
  | 'Running'
  | 'Awaiting confirmation'
  | 'Completed'
  | 'Failed';

export type AutomationLogEntry = {
  level: 'info' | 'warning' | 'error';
  message: string;
  timestamp: string;
};

export type AutomationFieldResult = {
  field: string;
  selector: string;
  status: 'filled' | 'skipped' | 'missing';
  reason?: string;
};

@Entity('automation_runs')
export class AutomationRunEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => JobLeadEntity, { nullable: false, onDelete: 'CASCADE' })
  jobLead: JobLeadEntity;

  @ManyToOne(() => ApplicationEntity, { nullable: true, onDelete: 'SET NULL' })
  application?: ApplicationEntity | null;

  @Column()
  source: string;

  @Column()
  status: AutomationRunStatus;

  @Column({ type: 'jsonb' })
  logs: AutomationLogEntry[];

  @Column({ type: 'jsonb' })
  fields: AutomationFieldResult[];

  @Column({ nullable: true })
  screenshotPath?: string;

  @Column({ type: 'text', nullable: true })
  errorMessage?: string;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt?: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt?: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
