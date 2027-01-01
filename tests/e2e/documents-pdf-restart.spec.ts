import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { startSession, type Session } from './collider-three-helpers';

test.setTimeout(300000);
const sha256 = (bytes: Buffer | Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
const fixture = (name: string) =>
  path.resolve('tests/fixtures/pdf', name);

async function pollJob(
  session: Session,
  workspaceId: string,
  jobId: string,
  want: string,
  tries = 60,
) {
  let job: Record<string, any> | undefined;
  for (let i = 0; i < tries && (!job || job.state !== want); i++) {
    await new Promise(r => setTimeout(r, 1000));
    const list = await session.call('jobs', 'list', { workspaceId });
    job = (list.body.jobs as Array<Record<string, any>>).find(j => j.id === jobId);
  }
  return job;
}

test('documents PDF: multipart PDF above 64 KiB can finish after a controlled API restart', async ({ page }) => {
  const session = await startSession(page, true);
  try {
    const workspaceId = session.workspaceId;
    const bytes = fs.readFileSync(fixture('multipart-large.pdf'));
    expect(bytes.length).toBeGreaterThan(65536);

    const opened = await session.call('jobs', 'ingest-begin', {
      workspaceId,
      fileName: 'multipart-large.pdf',
      bytes: bytes.length,
      sha256: sha256(bytes),
      privacy: 'private',
    });
    expect(opened.status).toBe(200);
    const id = opened.body.id as string;

    // Send first part (32 KiB)
    const part1 = await session.call('jobs', 'ingest-part', {
      workspaceId,
      id,
      offset: 0,
      bytes: Array.from(bytes.subarray(0, 32768)),
      finish: false,
    });
    expect(part1.status).toBe(200);

    // Controlled API restart mid-upload
    await session.restartApi();

    // Send second part (32 KiB)
    const part2 = await session.call('jobs', 'ingest-part', {
      workspaceId,
      id,
      offset: 32768,
      bytes: Array.from(bytes.subarray(32768, 65536)),
      finish: false,
    });
    expect(part2.status).toBe(200);

    // Send final part (remaining ~5.4 KiB) with finish = true
    const part3 = await session.call('jobs', 'ingest-part', {
      workspaceId,
      id,
      offset: 65536,
      bytes: Array.from(bytes.subarray(65536)),
      finish: true,
    });
    expect(part3.status).toBe(200);

    const job = await pollJob(session, workspaceId, id, 'Completed');
    console.log('Polled job:', JSON.stringify(job));
    expect(job?.state).toBe('Completed');

    // Verify document was published and cataloged
    const list = await session.call('memories', 'list', {
      workspaceId,
      kind: 'document',
    });
    console.log('List response:', list.status, JSON.stringify(list.body));
    const docs = list.body.memories as Array<Record<string, any>>;
    const found = docs.find(d => d.title === 'multipart-large.pdf');
    expect(found).toBeDefined();
    expect(found.document.mediaType).toBe('application/pdf');
    expect(found.document.pages).toHaveLength(2);

    const read = await session.call('memories', 'read', {
      workspaceId,
      id: found.id,
    });
    expect(read.body.body).toContain('Harbor report multipart page one');
    expect(read.body.body).toContain('Harbor report multipart page two aurora');
  } finally {
    await session.cleanup();
  }
});
