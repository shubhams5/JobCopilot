import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationEntity } from '../applications/application.entity';
import { RecruiterEntity } from '../recruiter/recruiter.entity';
import { SentEmailEntity } from '../email/sent-email.entity';
import {
  CreateRecruiterResponseDto,
  RecruiterResponseFilterDto,
} from './recruiter-response.dto';
import { RecruiterResponseEntity } from './recruiter-response.entity';

@Injectable()
export class RecruiterResponsesService {
  constructor(
    @InjectRepository(RecruiterResponseEntity)
    private readonly recruiterResponsesRepository: Repository<RecruiterResponseEntity>,
    @InjectRepository(ApplicationEntity)
    private readonly applicationsRepository: Repository<ApplicationEntity>,
    @InjectRepository(RecruiterEntity)
    private readonly recruitersRepository: Repository<RecruiterEntity>,
    @InjectRepository(SentEmailEntity)
    private readonly sentEmailsRepository: Repository<SentEmailEntity>,
  ) {}

  async create(dto: CreateRecruiterResponseDto) {
    const application = await this.applicationsRepository.findOne({
      where: { id: dto.applicationId },
      relations: { recruiter: true },
    });

    if (!application) {
      throw new NotFoundException(`Application ${dto.applicationId} not found`);
    }

    const recruiter = dto.recruiterId
      ? await this.findRecruiter(dto.recruiterId)
      : application.recruiter ?? null;

    const sentEmail = dto.sentEmailId
      ? await this.findSentEmail(dto.sentEmailId)
      : null;

    const response = this.recruiterResponsesRepository.create({
      application,
      recruiter: recruiter ?? undefined,
      sentEmail: sentEmail ?? undefined,
      responseType: dto.responseType,
      receivedAt: new Date(dto.receivedAt),
      notes: dto.notes,
      outcome: dto.outcome,
    });

    const savedResponse = await this.recruiterResponsesRepository.save(response);
    return this.findOne(savedResponse.id);
  }

  async findAll(filters: RecruiterResponseFilterDto = {}) {
    const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
    const responses = await this.recruiterResponsesRepository.find({
      where: {
        ...(filters.applicationId
          ? { application: { id: filters.applicationId } }
          : {}),
        ...(filters.outcome ? { outcome: filters.outcome } : {}),
      },
      relations: {
        application: { recruiter: true },
        recruiter: true,
        sentEmail: true,
      },
      order: { receivedAt: 'DESC' },
      take: limit,
    });

    return responses.map((response) => this.toResponse(response));
  }

  async findOne(id: string) {
    const response = await this.requireResponseEntity(id);
    return this.toResponse(response);
  }

  private async requireResponseEntity(id: string) {
    const response = await this.recruiterResponsesRepository.findOne({
      where: { id },
      relations: {
        application: { recruiter: true },
        recruiter: true,
        sentEmail: true,
      },
    });

    if (!response) {
      throw new NotFoundException(`Recruiter response ${id} not found`);
    }

    return response;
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

  private async findSentEmail(id: string) {
    const sentEmail = await this.sentEmailsRepository.findOne({
      where: { id },
    });

    if (!sentEmail) {
      throw new NotFoundException(`Sent email ${id} not found`);
    }

    return sentEmail;
  }

  private toResponse(response: RecruiterResponseEntity) {
    return {
      id: response.id,
      applicationId: response.application.id,
      company: response.application.company,
      role: response.application.role,
      recruiterId: response.recruiter?.id ?? null,
      recruiterName: response.recruiter?.name ?? null,
      sentEmailId: response.sentEmail?.id ?? null,
      sentEmailSubject: response.sentEmail?.subject ?? null,
      responseType: response.responseType,
      receivedAt: response.receivedAt.toISOString(),
      notes: response.notes ?? null,
      outcome: response.outcome,
      createdAt: response.createdAt.toISOString(),
      updatedAt: response.updatedAt.toISOString(),
    };
  }
}
