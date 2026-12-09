import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { decryptRefreshToken } from './encryption';

type DriveConnection = {
  encrypted_refresh_token: string | null;
  status: string;
};

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
};

export async function getGoogleDriveAccessToken(userId: string): Promise<string> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from('vault_google_drive_connections')
    .select('encrypted_refresh_token,status')
    .eq('user_id', userId)
    .maybeSingle<DriveConnection>();

  if (error) throw new Error('Could not retrieve Google Drive connection.');
  if (!data || data.status !== 'connected' || !data.encrypted_refresh_token) {
    throw new Error('Google Drive is not connected. Please reconnect it.');
  }

  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('Google Drive OAuth is not configured.');
  }

  const refreshToken = decryptRefreshToken(data.encrypted_refresh_token);
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  });

  const result = await response.json() as GoogleTokenResponse;

  if (!response.ok || !result.access_token) {
    if (result.error === 'invalid_grant') {
      await admin
        .from('vault_google_drive_connections')
        .update({
          status: 'reconnect_required',
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
    }

    throw new Error(
      result.error === 'invalid_grant'
        ? 'Google Drive access has expired. Please reconnect it.'
        : 'Could not obtain Google Drive access.'
    );
  }

  return result.access_token;
}

export async function googleDriveFetch(
  userId: string,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!path.startsWith('/')) {
    throw new Error('Invalid Google Drive API path.');
  }

  const accessToken = await getGoogleDriveAccessToken(userId);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  return fetch(`https://www.googleapis.com${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
}