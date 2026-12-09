import { NextRequest, NextResponse } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { encryptRefreshToken } from '@/lib/google-drive/encryption';
import { GOOGLE_DRIVE_STATE_COOKIE } from '@/lib/google-drive/oauth';

type GoogleTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  error?: string;
};

type GoogleUserInfo = {
  sub?: string;
  email?: string;
};

type DriveFolderResponse = {
  id?: string;
};

function finish(request: NextRequest, result: string) {
  const response = NextResponse.redirect(
    new URL(`/?drive=${result}`, request.url)
  );

  response.cookies.set(GOOGLE_DRIVE_STATE_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/google-drive/callback',
    maxAge: 0,
  });

  return response;
}

export async function GET(request: NextRequest) {
  const googleError = request.nextUrl.searchParams.get('error');
  if (googleError) return finish(request, 'cancelled');

  const code = request.nextUrl.searchParams.get('code');
  const returnedState = request.nextUrl.searchParams.get('state');
  const cookieValue = request.cookies.get(GOOGLE_DRIVE_STATE_COOKIE)?.value;

  if (!code || !returnedState || !cookieValue) {
    return finish(request, 'invalid_callback');
  }

  let savedState: { state: string; userId: string };

  try {
    savedState = JSON.parse(cookieValue);
  } catch {
    return finish(request, 'invalid_state');
  }

  if (
    !savedState.state ||
    !savedState.userId ||
    savedState.state !== returnedState
  ) {
    return finish(request, 'invalid_state');
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user || user.id !== savedState.userId) {
    return finish(request, 'session_mismatch');
  }

  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_DRIVE_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    return finish(request, 'configuration_error');
  }

  try {
    const tokenResponse = await fetch(
      'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
        cache: 'no-store',
      }
    );

    if (!tokenResponse.ok) {
      return finish(request, 'token_exchange_failed');
    }

    const tokens = await tokenResponse.json() as GoogleTokenResponse;

    if (!tokens.access_token) {
      return finish(request, 'token_exchange_failed');
    }

    const userResponse = await fetch(
      'https://openidconnect.googleapis.com/v1/userinfo',
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        cache: 'no-store',
      }
    );

    if (!userResponse.ok) {
      return finish(request, 'account_lookup_failed');
    }

    const googleUser = await userResponse.json() as GoogleUserInfo;

    if (!googleUser.sub) {
      return finish(request, 'account_lookup_failed');
    }

    const admin = createAdminClient();

    const { data: existing, error: lookupError } = await admin
      .from('vault_google_drive_connections')
      .select('encrypted_refresh_token, vault_folder_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (lookupError) {
      return finish(request, 'connection_lookup_failed');
    }

    const refreshToken = tokens.refresh_token
      ? encryptRefreshToken(tokens.refresh_token)
      : existing?.encrypted_refresh_token;

    if (!refreshToken) {
      return finish(request, 'refresh_token_missing');
    }

    let folderId = existing?.vault_folder_id;

    if (!folderId) {
      const folderResponse = await fetch(
        'https://www.googleapis.com/drive/v3/files?fields=id',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokens.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Vault',
            mimeType: 'application/vnd.google-apps.folder',
          }),
          cache: 'no-store',
        }
      );

      if (!folderResponse.ok) {
        return finish(request, 'folder_creation_failed');
      }

      const folder = await folderResponse.json() as DriveFolderResponse;
      if (!folder.id) {
        return finish(request, 'folder_creation_failed');
      }

      folderId = folder.id;
    }

    const now = new Date().toISOString();

    const { error: saveError } = await admin
      .from('vault_google_drive_connections')
      .upsert({
        user_id: user.id,
        google_account_id: googleUser.sub,
        google_email: googleUser.email ?? null,
        encrypted_refresh_token: refreshToken,
        token_encryption_version: 1,
        vault_folder_id: folderId,
        status: 'connected',
        connected_at: now,
        last_verified_at: now,
        disconnected_at: null,
        updated_at: now,
      }, { onConflict: 'user_id' });

    if (saveError) {
      return finish(request, 'connection_save_failed');
    }

    return finish(request, 'connected');
  } catch {
    return finish(request, 'connection_failed');
  }
}