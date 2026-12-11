import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from './storage.service';

describe('StorageService', () => {
  let tempDir: string;
  let service: StorageService;

  beforeAll(async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), 'resqnet-storage-'));
    const config = {
      get: (key: string, def: unknown) => {
        if (key === 'UPLOAD_DIR') return tempDir;
        if (key === 'MAX_UPLOAD_SIZE_MB') return 5;
        return def;
      },
    } as unknown as ConfigService;
    service = new StorageService(config);
  });

  afterAll(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('saves and reads back a valid PNG buffer', async () => {
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const incidentId = '11111111-1111-4111-8111-111111111111';

    const saved = await service.saveIncidentAttachment(incidentId, {
      originalname: 'flood-photo.png',
      mimetype: 'image/png',
      size: validPng.length,
      buffer: validPng,
    });

    expect(saved.key).toMatch(new RegExp(`^${incidentId}/[0-9a-f-]+\\.png$`));
    const readBack = await service.readIncidentAttachment(saved.key);
    expect(readBack.equals(validPng)).toBe(true);
  });

  it('rejects a spoofed HTML file disguised with image/jpeg mime type', async () => {
    const fakeJpeg = Buffer.from('<script>alert(1)</script>1234567890');
    await expect(
      service.saveIncidentAttachment('11111111-1111-4111-8111-111111111111', {
        originalname: 'evil.jpg',
        mimetype: 'image/jpeg',
        size: fakeJpeg.length,
        buffer: fakeJpeg,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks path traversal keys on attachment reads', async () => {
    await expect(
      service.readIncidentAttachment('../../etc/passwd'),
    ).rejects.toThrow(BadRequestException);
  });
});
