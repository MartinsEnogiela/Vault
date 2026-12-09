import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import { googleDriveFetch } from './client';

export type GoogleDriveFile = {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
};

function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

async function requireSuccess(response: Response, message: string): Promise<void> {
  if (!response.ok) {
    throw new Error(message);
  }
}

export async function createJsonFile(
  userId: string,
  parentFolderId: string,
  fileName: string,
  data: unknown
): Promise<{ file: GoogleDriveFile; contentSha256: string }> {
  const content = JSON.stringify(data);

  if (content === undefined) {
    throw new Error('Resource content could not be serialized.');
  }

  const boundary = `vault_${randomUUID().replace(/-/g, '')}`;

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [parentFolderId],
  };

  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const response = await googleDriveFetch(
    userId,
    '/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,parents,trashed',
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  await requireSuccess(response, 'Could not upload the resource to Google Drive.');

  const file = await response.json() as GoogleDriveFile;

  if (!file.id) {
    throw new Error('Google Drive did not return a file ID.');
  }

  return {
    file,
    contentSha256: hashContent(content),
  };
}

export async function updateJsonFile(
  userId: string,
  fileId: string,
  data: unknown
): Promise<string> {
  const content = JSON.stringify(data);

  if (content === undefined) {
    throw new Error('Resource content could not be serialized.');
  }

  const response = await googleDriveFetch(
    userId,
    `/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: content,
    }
  );

  await requireSuccess(response, 'Could not update the Google Drive resource.');

  return hashContent(content);
}

export async function readJsonFile<T>(
  userId: string,
  fileId: string
): Promise<T> {
  const response = await googleDriveFetch(
    userId,
    `/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );

  await requireSuccess(response, 'Could not read the Google Drive resource.');

  try {
    return await response.json() as T;
  } catch {
    throw new Error('The Google Drive resource contains invalid JSON.');
  }
}

export async function verifyDriveFile(
  userId: string,
  fileId: string,
  expectedParentFolderId: string
): Promise<GoogleDriveFile> {
  const response = await googleDriveFetch(
    userId,
    `/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,parents,trashed`
  );

  await requireSuccess(response, 'Could not verify the Google Drive file.');

  const file = await response.json() as GoogleDriveFile;

  if (
    file.trashed ||
    file.mimeType !== 'application/json' ||
    !file.parents?.includes(expectedParentFolderId)
  ) {
    throw new Error('The Google Drive file failed storage verification.');
  }

  return file;
}