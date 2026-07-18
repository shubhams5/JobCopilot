import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CandidateProfileDto } from '../application-automation/application-automation.dto';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import { ApplySessionItemEntity } from './apply-session-item.entity';

export type ApplySessionSource = 'linkedin' | 'naukri';

export type ApplySessionStatus =
  | 'Pending'
  | 'Running'
  | 'Paused'
  | 'Completed'
  | 'Failed'
  | 'Cancelled';

export type ApplyRelevanceMode = 'fit_score' | 'search_only';

export type NaukriApplyMode = 'search' | 'recommended';

export type ApplySessionCriteria = {
  query?: string;
  queries?: string[];
  location?: string;
  limit: number;
  relevanceMode: ApplyRelevanceMode;
  minFitScore: number;
  naukriMode?: NaukriApplyMode;
  fitCriteria?: FitScoreCriteriaDto;
};

export type ApplySessionStats = {
  discovered: number;
  skipped: number;
  applied: number;
  paused: number;
  failed: number;
};

export type ApplySessionLogEntry = {
  level: 'info' | 'warning' | 'error';
  message: string;
  timestamp: string;
};

export type ApplySessionAutoFollowup = {
  templateId?: string;
  scheduledAt?: string;
  delayDays?: number;
  recipientEmail?: string;
  notes?: string;
};

@Entity('apply_sessions')
export class ApplySessionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  source: ApplySessionSource;

  @Column({ default: 'Pending' })
  status: ApplySessionStatus;

  @Column({ type: 'jsonb' })
  criteria: ApplySessionCriteria;

  @Column({ type: 'jsonb' })
  profile: CandidateProfileDto;

  @Column({ type: 'jsonb', default: {} })
  answerBank: Record<string, string>;

  @Column({ type: 'jsonb', nullable: true })
  autoFollowup?: ApplySessionAutoFollowup | null;

  @Column({ type: 'jsonb' })
  stats: ApplySessionStats;

  @Column({ type: 'jsonb', default: [] })
  logs: ApplySessionLogEntry[];

  @Column({ type: 'text', nullable: true })
  errorMessage?: string;

  @OneToMany(() => ApplySessionItemEntity, (item) => item.session)
  items?: ApplySessionItemEntity[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
