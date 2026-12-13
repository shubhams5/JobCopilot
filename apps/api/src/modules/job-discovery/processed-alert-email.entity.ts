import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('processed_alert_emails')
@Index(['messageId'], { unique: true })
export class ProcessedAlertEmailEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  messageId: string;

  @Column({ default: '' })
  sender: string;

  @Column({ nullable: true })
  subject?: string;

  @Column({ type: 'timestamptz', nullable: true })
  receivedAt?: Date;

  @Column({ type: 'int', default: 0 })
  leadsExtracted: number;

  @CreateDateColumn({ type: 'timestamptz' })
  processedAt: Date;
}
