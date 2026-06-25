import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('email_templates')
export class EmailTemplateEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  subject: string;

  @Column()
  body: string;

  @Column({ nullable: true })
  description?: string;
}
