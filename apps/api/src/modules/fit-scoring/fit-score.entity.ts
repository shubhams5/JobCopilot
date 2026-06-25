import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { JobLeadEntity } from '../job-discovery/job-lead.entity';

export type FitScoreRecommendation =
  | 'Strong fit'
  | 'Potential fit'
  | 'Weak fit'
  | 'Not recommended';

export type FitScoreBreakdownItem = {
  category: string;
  score: number;
  maxScore: number;
  matched: string[];
  missing: string[];
  note: string;
};

export type FitScoreCriteriaSnapshot = {
  targetRoles: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  excludedKeywords: string[];
  locations: string[];
  minimumSalary?: number;
};

@Entity('fit_scores')
export class FitScoreEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => JobLeadEntity, (jobLead) => jobLead.fitScores, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  jobLead: JobLeadEntity;

  @Column({ type: 'int' })
  score: number;

  @Column()
  recommendation: FitScoreRecommendation;

  @Column({ type: 'jsonb' })
  breakdown: FitScoreBreakdownItem[];

  @Column({ type: 'jsonb' })
  criteria: FitScoreCriteriaSnapshot;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
