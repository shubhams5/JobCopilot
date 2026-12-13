import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { PDFParse } from 'pdf-parse';

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt']);
const SAFE_ID_PATTERN = /^[a-z0-9-]+$/i;

export type StoredResumeFile = {
  resumeFileId: string;
  filePath: string;
  originalName: string;
};

export function getResumeStorageDir(): string {
  return resolve(
    process.env.RESUME_STORAGE_DIR?.trim() ||
      join(process.cwd(), 'uploads', 'resumes'),
  );
}

export function sanitizeFilename(filename: string): string {
  const base = filename
    .replace(/[/\\]/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 100);
  return base || 'resume';
}

export function validateResumeFile(file: {
  originalname?: string;
  mimetype?: string;
  buffer?: Buffer;
  size?: number;
}): { extension: '.pdf' | '.txt'; buffer: Buffer; originalName: string } {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Uploaded resume file is empty.');
  }
  const size = file.size ?? file.buffer.length;
  if (size > MAX_RESUME_BYTES) {
    throw new BadRequestException(
      'Resume file exceeds maximum allowed size of 10 MB.',
    );
  }

  const originalName = (file.originalname ?? 'resume').trim();
  const extension = extname(originalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new BadRequestException(
      `Unsupported resume file type "${extension || 'unknown'}". Upload a .pdf or .txt file.`,
    );
  }

  return {
    extension: extension as '.pdf' | '.txt',
    buffer: file.buffer,
    originalName,
  };
}

export function saveUploadedResume(file: {
  originalname: string;
  buffer: Buffer;
}): StoredResumeFile {
  const dir = getResumeStorageDir();
  mkdirSync(dir, { recursive: true });
  const resumeFileId = randomUUID();
  const safeName = sanitizeFilename(file.originalname);
  const filePath = join(dir, `${resumeFileId}__${safeName}`);
  writeFileSync(filePath, file.buffer);
  return {
    resumeFileId,
    filePath,
    originalName: file.originalname,
  };
}

export function resolveStoredResumePath(resumeFileId?: string | null): string | null {
  const id = (resumeFileId ?? '').trim();
  if (!id || !SAFE_ID_PATTERN.test(id)) {
    return null;
  }

  const dir = getResumeStorageDir();
  if (!existsSync(dir)) {
    return null;
  }

  const prefix = `${id}__`;
  const match = readdirSync(dir).find((entry) => entry.startsWith(prefix));
  if (!match) {
    return null;
  }

  const fullPath = join(dir, match);
  return existsSync(fullPath) ? fullPath : null;
}

export async function extractResumeTextFromBuffer(
  buffer: Buffer,
  extension: '.pdf' | '.txt',
): Promise<{ text: string; isScannedOrEmpty: boolean }> {
  if (extension === '.txt') {
    const text = buffer.toString('utf8').replace(/\0/g, '').trim();
    return { text, isScannedOrEmpty: text.length < 20 };
  }

  const parser = new PDFParse({ data: buffer });
  try {
    const parsed = await parser.getText();
    const text = (parsed.text ?? '').replace(/\0/g, '').trim();
    return { text, isScannedOrEmpty: text.length < 20 };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
