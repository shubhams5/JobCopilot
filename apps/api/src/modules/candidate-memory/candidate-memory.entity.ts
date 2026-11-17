import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

type JsonObject = Record<string, unknown>;

@Entity('candidate_memory')
export class CandidateMemoryEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  fullName?: string;

  @Column({ nullable: true })
  email?: string;

  @Column({ nullable: true })
  phone?: string;

  @Column({ nullable: true })
  linkedinUrl?: string;

  @Column({ nullable: true })
  githubUrl?: string;

  @Column({ nullable: true })
  portfolioUrl?: string;

  @Column({ nullable: true })
  location?: string;

  @Column({ type: 'date', nullable: true })
  dateOfBirth?: string;

  @Column({ nullable: true })
  currentCompany?: string;

  @Column({ nullable: true })
  currentDesignation?: string;

  @Column({ type: 'int', nullable: true })
  totalExperienceMonths?: number;

  @Column({ type: 'int', nullable: true })
  noticePeriodDays?: number;

  @Column({ type: 'float', nullable: true })
  currentCTC?: number;

  @Column({ type: 'float', nullable: true })
  expectedCTC?: number;

  @Column({ type: 'jsonb', default: [] })
  preferredLocations: string[];

  @Column({ type: 'jsonb', default: [] })
  preferredRoles: string[];

  @Column({ type: 'text', nullable: true })
  professionalSummary?: string;

  @Column({ type: 'jsonb', default: [] })
  backendSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  frontendSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  databaseSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  cloudSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  devopsSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  aiSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  softSkills: string[];

  @Column({ type: 'jsonb', default: [] })
  workHistory: JsonObject[];

  @Column({ type: 'jsonb', default: [] })
  education: JsonObject[];

  @Column({ type: 'jsonb', default: [] })
  achievements: JsonObject[];

  @Column({ nullable: true })
  resumeFileId?: string;

  /** Repo-relative or absolute path to the source resume file (e.g. PDF). */
  @Column({ nullable: true })
  resumePath?: string;

  @Column({ type: 'text', nullable: true })
  resumeText?: string;

  @Column({ nullable: true })
  resumeVersion?: string;

  @Column({ type: 'jsonb', default: {} })
  screeningAnswers: Record<string, string>;

  @Column({ type: 'jsonb', default: {} })
  screeningAnswerMeta: Record<
    string,
    { source: 'user' | 'seed' | 'import' | 'ai'; verified: boolean; updatedAt?: string }
  >;

  @Column({ type: 'jsonb', default: {} })
  factProvenance: {
    seeded?: boolean;
    profileVerified?: boolean;
    compensationVerified?: boolean;
    noticeVerified?: boolean;
    experienceVerified?: boolean;
    relocationVerified?: boolean;
    resumeSource?: 'user' | 'import' | 'bundled-default' | null;
    resumeVerified?: boolean;
  };

  @Column({ default: true })
  allowRemote: boolean;

  @Column({ default: true })
  allowHybrid: boolean;

  @Column({ default: true })
  allowRelocation: boolean;

  @Column({ default: true })
  autoGenerateCoverLetter: boolean;

  @Column({ default: true })
  autoGenerateRecruiterMessage: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
