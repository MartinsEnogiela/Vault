import 'server-only';

import { randomBytes } from 'node:crypto';

export const GOOGLE_DRIVE_STATE_COOKIE = 'vault_google_drive_oauth_state';

export function createGoogleDriveOAuthState(): string {
  return randomBytes(32).toString('hex');
}

export function buildGoogleDriveAuthorizationUrl(state: string): string {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_DRIVE_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    throw new Error('Google Drive OAuth is not configured.');
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: [
      'openid',
      'email',
      'profile',
      'https://www.googleapis.com/auth/drive.file',
    ].join(' '),
    state,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}