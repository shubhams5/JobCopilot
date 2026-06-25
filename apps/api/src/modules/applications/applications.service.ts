import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationEntity } from './application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import {
  ApplicationFilterDto,
  CreateApplicationDto,
  UpdateApplicationDto,
} from './application.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    @InjectRepository(RecruiterEntity)
    private readonly recruitersRepository: Repository<RecruiterEntity>,
  ) {}

  async create(dto: CreateApplicationDto) {
    const recruiter = dto.recruiterId
      ? await this.findRecruiter(dto.recruiterId)
      : null;

    const application = this.applicationsRepository.create({
      company: dto.company,
      role: dto.role,
      status: dto.status,
      jobLink: dto.jobLink,
      salaryMin: dto.salaryMin,
      salaryMax: dto.salaryMax,
      notes: dto.notes,
      recruiter: recruiter ?? undefined,
    });

    const savedApplication =
      await this.applicationsRepository.save(application);
    return this.findOne(savedApplication.id);
  }

  async findAll(filters: ApplicationFilterDto = {}) {
    return this.applicationsRepository.find({
      where: filters.status ? { status: filters.status } : {},
      relations: { recruiter: true },
      order: { company: 'ASC', role: 'ASC' },
    });
  }

  async findOne(id: string) {
    const application = await this.applicationsRepository.findOne({
      where: { id },
      relations: { recruiter: true },
    });

    if (!application) {
      throw new NotFoundException(`Application ${id} not found`);
    }

    return application;
  }

  async update(id: string, dto: UpdateApplicationDto) {
    const application = await this.findOne(id);
    const recruiter = dto.recruiterId
      ? await this.findRecruiter(dto.recruiterId)
      : dto.recruiterId === undefined
        ? application.recruiter
        : null;

    Object.assign(application, {
      company: dto.company ?? application.company,
      role: dto.role ?? application.role,
      status: dto.status ?? application.status,
      jobLink: dto.jobLink ?? application.jobLink,
      salaryMin: dto.salaryMin ?? application.salaryMin,
      salaryMax: dto.salaryMax ?? application.salaryMax,
      notes: dto.notes ?? application.notes,
      recruiter: recruiter ?? undefined,
    });

    await this.applicationsRepository.save(application);
    return this.findOne(id);
  }

  async remove(id: string) {
    const application = await this.findOne(id);
    await this.applicationsRepository.remove(application);
    return { deleted: true, id };
  }

  private async findRecruiter(id: string) {
    const recruiter = await this.recruitersRepository.findOne({
      where: { id },
    });

    if (!recruiter) {
      throw new NotFoundException(`Recruiter ${id} not found`);
    }

    return recruiter;
  }
}
