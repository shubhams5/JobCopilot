import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { ApplicationStatus } from '@jobcopilot/dtos';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { FollowupEntity } from '../followups/followup.entity';

@Entity('applications')
export class ApplicationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  company: string;

  @Column()
  role: string;

  @Column({ type: 'enum', enum: ApplicationStatus })
  status: ApplicationStatus;

  @Column({ nullable: true })
  jobLink?: string;

  @Column({ type: 'int', nullable: true })
  salaryMin?: number;

  @Column({ type: 'int', nullable: true })
  salaryMax?: number;

  @ManyToOne(() => RecruiterEntity, (recruiter) => recruiter.applications)
  recruiter?: RecruiterEntity;

  @OneToMany(() => FollowupEntity, (followup) => followup.application)
  followups?: FollowupEntity[];

  @Column({ type: 'date', nullable: true })
  dueDate?: string | null;

  @Column({ nullable: true })
  notes?: string;
}
