import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RecruiterEntity } from './recruiter.entity';
import { CreateRecruiterDto, UpdateRecruiterDto } from './recruiter.dto';

@Injectable()
export class RecruiterService {
  constructor(
    @InjectRepository(RecruiterEntity)
    private readonly recruitersRepository: Repository<RecruiterEntity>,
  ) {}

  async create(dto: CreateRecruiterDto) {
    const recruiter = this.recruitersRepository.create(dto);
    return this.recruitersRepository.save(recruiter);
  }

  async findAll() {
    return this.recruitersRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string) {
    const recruiter = await this.recruitersRepository.findOne({
      where: { id },
      relations: { applications: true },
    });

    if (!recruiter) {
      throw new NotFoundException(`Recruiter ${id} not found`);
    }

    return recruiter;
  }

  async update(id: string, dto: UpdateRecruiterDto) {
    const recruiter = await this.findOne(id);
    Object.assign(recruiter, dto);
    return this.recruitersRepository.save(recruiter);
  }

  async remove(id: string) {
    const recruiter = await this.findOne(id);
    await this.recruitersRepository.remove(recruiter);
    return { deleted: true, id };
  }
}
