import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { SentEmailEntity } from '../email/sent-email.entity';

export type RecruiterResponseType =
  | 'Email'
  | 'Phone'
  | 'LinkedIn'
  | 'In person'
  | 'Other';

export type RecruiterResponseOutcome =
  | 'Positive'
  | 'Interview scheduled'
  | 'Rejection'
  | 'Offer'
  | 'Negotiation'
  | 'Request for info'
  | 'Other';

@Entity('recruiter_responses')
export class RecruiterResponseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => ApplicationEntity, { nullable: false, onDelete: 'CASCADE' })
  application: ApplicationEntity;

  @ManyToOne(() => RecruiterEntity, { nullable: true, onDelete: 'SET NULL' })
  recruiter?: RecruiterEntity | null;

  @ManyToOne(() => SentEmailEntity, { nullable: true, onDelete: 'SET NULL' })
  sentEmail?: SentEmailEntity | null;

  @Column()
  responseType: RecruiterResponseType;

  @Column({ type: 'timestamptz' })
  receivedAt: Date;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Column()
  outcome: RecruiterResponseOutcome;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
