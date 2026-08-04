import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type JdAnalysisSource = 'LinkedIn' | 'Naukri' | 'Company Portal';

export type JdAnalysisKind = 'extract' | 'analyze';

export type JdRecommendation = 'Apply' | 'Maybe' | 'Skip';

export type JdStructuredResult = {
  summary: string;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  yearsOfExperience: string | null;
  education: string | null;
  location: string | null;
  salary: string | null;
  employmentType: string | null;
  technologies: string[];
  fitScore?: number | null;
  missingSkills?: string[];
  strengths?: string[];
  recommendation?: JdRecommendation | null;
};

@Entity('jd_analyses')
export class JdAnalysisEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  jobTitle?: string;

  @Column({ nullable: true })
  companyName?: string;

  @Column({ type: 'text' })
  jobDescription: string;

  @Column({ type: 'varchar' })
  source: JdAnalysisSource;

  @Column({ type: 'varchar' })
  kind: JdAnalysisKind;

  @Column({ type: 'jsonb' })
  structured: JdStructuredResult;

  @Column({ type: 'text' })
  humanReadableSummary: string;

  @Column({ type: 'varchar' })
  provider: string;

  @Column({ type: 'int', nullable: true })
  fitScore?: number | null;

  @Column({ type: 'varchar', nullable: true })
  recommendation?: JdRecommendation | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
