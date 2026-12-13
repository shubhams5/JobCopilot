import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { FitScoreEntity } from '../fit-scoring/fit-score.entity';

export type JobLeadSource =
  | 'linkedin'
  | 'indeed'
  | 'naukri'
  | 'greenhouse'
  | 'lever'
  | 'manual';

export type JobLeadStatus =
  | 'Discovered'
  | 'Qualified'
  | 'Rejected'
  | 'Applied'
  | 'Ignored';

export type JobLeadMetadata = Record<string, string | number | boolean | null>;

@Entity('job_leads')
@Index(['source', 'url'], { unique: true })
export class JobLeadEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  source: JobLeadSource;

  @Column({ nullable: true })
  externalId?: string;

  @Column()
  title: string;

  @Column()
  company: string;

  @Column({ nullable: true })
  location?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'text' })
  url: string;

  @Column({ nullable: true })
  remote?: boolean;

  @Column({ type: 'int', nullable: true })
  salaryMin?: number;

  @Column({ type: 'int', nullable: true })
  salaryMax?: number;

  @Column({ default: 'Discovered' })
  status: JobLeadStatus;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: JobLeadMetadata | null;

  @ManyToOne(() => ApplicationEntity, { nullable: true, onDelete: 'SET NULL' })
  application?: ApplicationEntity | null;

  @OneToMany(() => FitScoreEntity, (fitScore) => fitScore.jobLead)
  fitScores?: FitScoreEntity[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
