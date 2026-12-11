import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

export interface StoredFileResult {
  key: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_VERIFICATION_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

@Injectable()
export class StorageService {
  private readonly baseUploadDir: string;
  private readonly maxBytes: number;

  constructor(private readonly configService: ConfigService) {
    const rawDir = this.configService.get<string>('UPLOAD_DIR', './uploads');
    this.baseUploadDir = path.resolve(rawDir);
    const maxMb = this.configService.get<number>('MAX_UPLOAD_SIZE_MB', 5);
    this.maxBytes = maxMb * 1024 * 1024;
  }

  async saveIncidentAttachment(
    incidentId: string,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ): Promise<StoredFileResult> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException({
        code: 'UPLOAD_EMPTY_FILE',
        message: 'Uploaded attachment is empty',
      });
    }

    if (file.size > this.maxBytes) {
      throw new BadRequestException({
        code: 'UPLOAD_FILE_TOO_LARGE',
        message: `File exceeds maximum allowed size of ${Math.round(this.maxBytes / (1024 * 1024))}MB`,
      });
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException({
        code: 'UPLOAD_UNSUPPORTED_TYPE',
        message: 'Only JPEG, PNG, and WebP images are permitted',
      });
    }

    const detectedExt = this.detectImageExtension(file.buffer, file.mimetype);
    if (!detectedExt) {
      throw new BadRequestException({
        code: 'UPLOAD_SIGNATURE_MISMATCH',
        message: 'File binary signature does not match a valid JPEG, PNG, or WebP image',
      });
    }

    const safeFileName = `${randomUUID()}.${detectedExt}`;
    const relativeKey = `${incidentId}/${safeFileName}`;
    const targetDir = path.resolve(this.baseUploadDir, 'incidents', incidentId);
    const targetPath = path.resolve(targetDir, safeFileName);

    this.assertInsideBaseDir(targetPath);

    await mkdir(targetDir, { recursive: true });
    await writeFile(targetPath, file.buffer);

    return {
      key: relativeKey,
      originalName: path.basename(file.originalname).slice(0, 120),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
    };
  }

  async readIncidentAttachment(storageKey: string): Promise<Buffer> {
    const normalized = storageKey.replace(/\\/g, '/');
    if (normalized.includes('..') || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(normalized)) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_KEY',
        message: 'Malformed attachment identifier',
      });
    }

    const fullPath = path.resolve(this.baseUploadDir, 'incidents', normalized);
    this.assertInsideBaseDir(fullPath);

    try {
      return await readFile(fullPath);
    } catch {
      throw new NotFoundException({
        code: 'ATTACHMENT_NOT_FOUND',
        message: 'Attachment file not found',
      });
    }
  }

  async deleteIncidentAttachment(storageKey: string): Promise<void> {
    const normalized = storageKey.replace(/\\/g, '/');
    if (normalized.includes('..')) return;
    const fullPath = path.resolve(this.baseUploadDir, 'incidents', normalized);
    this.assertInsideBaseDir(fullPath);
    await rm(fullPath, { force: true });
  }

  async saveVolunteerVerificationDoc(
    volunteerProfileId: string,
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ): Promise<StoredFileResult> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException({
        code: 'UPLOAD_EMPTY_FILE',
        message: 'Uploaded verification document is empty',
      });
    }

    if (file.size > this.maxBytes) {
      throw new BadRequestException({
        code: 'UPLOAD_FILE_TOO_LARGE',
        message: `Document exceeds maximum size of ${Math.round(this.maxBytes / (1024 * 1024))}MB`,
      });
    }

    if (!ALLOWED_VERIFICATION_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException({
        code: 'UPLOAD_UNSUPPORTED_TYPE',
        message: 'Only JPEG, PNG, WebP, or PDF verification documents are allowed',
      });
    }

    const detectedExt =
      file.mimetype === 'application/pdf'
        ? this.detectPdfExtension(file.buffer)
        : this.detectImageExtension(file.buffer, file.mimetype);

    if (!detectedExt) {
      throw new BadRequestException({
        code: 'UPLOAD_SIGNATURE_MISMATCH',
        message: 'Document binary signature does not match declared file type',
      });
    }

    const safeFileName = `${randomUUID()}.${detectedExt}`;
    const relativeKey = `${volunteerProfileId}/${safeFileName}`;
    const targetDir = path.resolve(
      this.baseUploadDir,
      'verifications',
      volunteerProfileId,
    );
    const targetPath = path.resolve(targetDir, safeFileName);

    this.assertInsideBaseDir(targetPath);

    await mkdir(targetDir, { recursive: true });
    await writeFile(targetPath, file.buffer);

    return {
      key: relativeKey,
      originalName: path.basename(file.originalname).slice(0, 120),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
    };
  }

  async readVolunteerVerificationDoc(storageKey: string): Promise<Buffer> {
    const normalized = storageKey.replace(/\\/g, '/');
    if (
      normalized.includes('..') ||
      !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(normalized)
    ) {
      throw new BadRequestException({
        code: 'INVALID_VERIFICATION_KEY',
        message: 'Malformed verification document identifier',
      });
    }

    const fullPath = path.resolve(this.baseUploadDir, 'verifications', normalized);
    this.assertInsideBaseDir(fullPath);

    try {
      return await readFile(fullPath);
    } catch {
      throw new NotFoundException({
        code: 'VERIFICATION_DOC_NOT_FOUND',
        message: 'Verification document file not found',
      });
    }
  }

  private detectPdfExtension(buf: Buffer): 'pdf' | null {
    if (buf.length < 5) return null;
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return 'pdf';
    }
    return null;
  }

  private assertInsideBaseDir(resolvedPath: string): void {
    const baseWithSep = this.baseUploadDir.endsWith(path.sep)
      ? this.baseUploadDir
      : `${this.baseUploadDir}${path.sep}`;
    if (!resolvedPath.startsWith(baseWithSep)) {
      throw new BadRequestException({
        code: 'INVALID_STORAGE_PATH',
        message: 'Invalid storage path',
      });
    }
  }

  private detectImageExtension(
    buf: Buffer,
    declaredMime: string,
  ): 'jpg' | 'png' | 'webp' | null {
    if (buf.length < 12) return null;

    // JPEG: FF D8 FF
    if (
      declaredMime === 'image/jpeg' &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff
    ) {
      return 'jpg';
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      declaredMime === 'image/png' &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'png';
    }

    // WebP: RIFF....WEBP
    if (
      declaredMime === 'image/webp' &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'webp';
    }

    return null;
  }
}
