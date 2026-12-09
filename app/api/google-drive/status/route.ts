import { NextResponse } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { connected: false, error: 'sign_in_required' },
      { status: 401 }
    );
  }

  const admin = createAdminClient();

  const { data, error } = await admin
    .from('vault_google_drive_connections')
    .select('google_email, status, connected_at, last_verified_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { connected: false, error: 'status_unavailable' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    connected: data?.status === 'connected',
    status: data?.status ?? 'not_connected',
    email: data?.google_email ?? null,
    connectedAt: data?.connected_at ?? null,
    lastVerifiedAt: data?.last_verified_at ?? null,
  });
}