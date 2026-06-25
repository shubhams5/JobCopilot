import { Column, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { EmailTemplateEntity } from '../email-templates/email-template.entity';

@Entity('followups')
export class FollowupEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => ApplicationEntity, { nullable: false, onDelete: 'CASCADE' })
  application: ApplicationEntity;

  @ManyToOne(() => EmailTemplateEntity, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  template?: EmailTemplateEntity | null;

  @Column({ type: 'timestamptz' })
  scheduledAt: Date;

  @Column({ default: 'Scheduled' })
  status: string;

  @Column({ nullable: true })
  recipientEmail?: string;

  @Column({ nullable: true })
  notes?: string;
}
