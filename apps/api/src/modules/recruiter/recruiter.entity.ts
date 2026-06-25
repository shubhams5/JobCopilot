import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';

@Entity('recruiters')
export class RecruiterEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  email: string;

  @Column({ nullable: true })
  company?: string;

  @Column({ nullable: true })
  phone?: string;

  @Column({ nullable: true })
  notes?: string;

  @OneToMany(() => ApplicationEntity, (app) => app.recruiter)
  applications?: ApplicationEntity[];
}
