import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { FitScoreCriteriaDto } from '../job-discovery/job-lead.dto';
import {
  ApplyRelevanceMode,
  ApplySessionSource,
  NaukriApplyMode,
} from '../apply-sessions/apply-session.entity';

@Entity('candidate_profiles')
export class CandidateProfileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  fullName?: string;

  @Column({ nullable: true })
  email?: string;

  @Column({ nullable: true })
  phone?: string;

  @Column({ nullable: true })
  location?: string;

  @Column({ nullable: true })
  linkedInUrl?: string;

  @Column({ nullable: true })
  githubUrl?: string;

  @Column({ nullable: true })
  portfolioUrl?: string;

  @Column({ nullable: true })
  resumePath?: string;

  @Column({ type: 'text', nullable: true })
  coverLetter?: string;

  @Column({ type: 'jsonb', default: {} })
  answerBank: Record<string, string>;

  @Column({ type: 'jsonb', default: [] })
  skills: string[];

  @Column({ type: 'jsonb', default: [] })
  preferredSkills: string[];

  @Column({ nullable: true })
  defaultSource?: ApplySessionSource;

  @Column({ nullable: true })
  defaultLocation?: string;

  @Column({ nullable: true })
  defaultQuery?: string;

  @Column({ type: 'jsonb', default: [] })
  defaultQueries: string[];

  @Column({ nullable: true })
  defaultRelevanceMode?: ApplyRelevanceMode;

  @Column({ type: 'int', nullable: true })
  defaultMinFitScore?: number;

  @Column({ nullable: true })
  defaultNaukriMode?: NaukriApplyMode;

  @Column({ type: 'int', nullable: true })
  defaultLimit?: number;

  @Column({ type: 'jsonb', nullable: true })
  defaultFitCriteria?: FitScoreCriteriaDto | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
