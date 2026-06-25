import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';
import { FollowupEntity } from '../followups/followup.entity';

@Entity('sent_emails')
export class SentEmailEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => EmailTemplateEntity, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  template?: EmailTemplateEntity | null;

  @ManyToOne(() => ApplicationEntity, { nullable: true, onDelete: 'SET NULL' })
  application?: ApplicationEntity | null;

  @ManyToOne(() => FollowupEntity, { nullable: true, onDelete: 'SET NULL' })
  followup?: FollowupEntity | null;

  @Column()
  recipientEmail: string;

  @Column()
  subject: string;

  @Column({ type: 'text' })
  body: string;

  @Column()
  messageId: string;

  @Column({ default: 'Sent' })
  status: string;

  @Column({ type: 'jsonb', nullable: true })
  attachments?: Array<{
    filename: string;
    contentType?: string;
    size: number;
  }> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  sentAt: Date;
}
