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

  @Column({ type: 'varchar', nullable: true })
  fullName?: string | null;

  @Column({ type: 'varchar', nullable: true })
  email?: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone?: string | null;

  @Column({ type: 'varchar', nullable: true })
  linkedinUrl?: string | null;

  @Column({ type: 'varchar', nullable: true })
  githubUrl?: string | null;

  @Column({ type: 'varchar', nullable: true })
  portfolioUrl?: string | null;

  @Column({ type: 'varchar', nullable: true })
  location?: string | null;

  @Column({ type: 'date', nullable: true })
  dateOfBirth?: string | null;

  @Column({ type: 'varchar', nullable: true })
  currentCompany?: string | null;

  @Column({ type: 'varchar', nullable: true })
  currentDesignation?: string | null;

  @Column({ type: 'int', nullable: true })
  totalExperienceMonths?: number | null;

  @Column({ type: 'int', nullable: true })
  noticePeriodDays?: number | null;

  @Column({ type: 'float', nullable: true })
  currentCTC?: number | null;

  @Column({ type: 'float', nullable: true })
  expectedCTC?: number | null;

  @Column({ type: 'jsonb', default: [] })
  preferredLocations: string[];

  @Column({ type: 'jsonb', default: [] })
  preferredRoles: string[];

  @Column({ type: 'text', nullable: true })
  professionalSummary?: string | null;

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

  @Column({ type: 'varchar', nullable: true })
  resumeFileId?: string | null;

  /** Internal storage path to the uploaded resume file. */
  @Column({ type: 'varchar', nullable: true })
  resumePath?: string | null;

  @Column({ type: 'text', nullable: true })
  resumeText?: string | null;

  @Column({ type: 'varchar', nullable: true })
  resumeVersion?: string | null;

  @Column({ type: 'jsonb', default: {} })
  screeningAnswers: Record<string, string>;

  @Column({ type: 'jsonb', default: {} })
  screeningAnswerMeta: Record<
    string,
    {
      source: 'user' | 'seed' | 'import' | 'ai' | 'naukri-manual';
      verified: boolean;
      updatedAt?: string;
      context?: {
        jobTitle?: string;
        company?: string;
        jobUrl?: string;
        capturedAt?: string;
      };
      alternatives?: Array<{
        answer: string;
        source: string;
        capturedAt: string;
        context?: {
          jobTitle?: string;
          company?: string;
          jobUrl?: string;
          capturedAt?: string;
        };
      }>;
    }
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
