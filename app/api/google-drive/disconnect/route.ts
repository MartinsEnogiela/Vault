import { NextResponse } from 'next/server';

import { decryptRefreshToken } from '@/lib/google-drive/encryption';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export async function POST() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'sign_in_required' },
      { status: 401 }
    );
  }

  const admin = createAdminClient();

  const { data: connection, error: lookupError } = await admin
    .from('vault_google_drive_connections')
    .select('encrypted_refresh_token')
    .eq('user_id', user.id)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json(
      { error: 'connection_lookup_failed' },
      { status: 500 }
    );
  }

  const now = new Date().toISOString();

  const { error: updateError } = await admin
    .from('vault_google_drive_connections')
    .update({
      status: 'disconnected',
      encrypted_refresh_token: null,
      disconnected_at: now,
      updated_at: now,
    })
    .eq('user_id', user.id);

  if (updateError) {
    return NextResponse.json(
      { error: 'disconnect_failed' },
      { status: 500 }
    );
  }

  if (connection?.encrypted_refresh_token) {
    try {
      const refreshToken = decryptRefreshToken(
        connection.encrypted_refresh_token
      );

      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ token: refreshToken }),
        cache: 'no-store',
      });
    } catch {
      // Vault access is disconnected even if Google revocation fails.
    }
  }

  return NextResponse.json({ disconnected: true });
}