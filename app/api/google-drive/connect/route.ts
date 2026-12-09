import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';
import {
  buildGoogleDriveAuthorizationUrl,
  createGoogleDriveOAuthState,
  GOOGLE_DRIVE_STATE_COOKIE,
} from '@/lib/google-drive/oauth';

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.redirect(
      new URL('/?drive=sign_in_required', request.url)
    );
  }

  try {
    const state = createGoogleDriveOAuthState();
    const authorizationUrl = buildGoogleDriveAuthorizationUrl(state);

    const response = NextResponse.redirect(authorizationUrl);

    response.cookies.set(
      GOOGLE_DRIVE_STATE_COOKIE,
      JSON.stringify({ state, userId: user.id }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/google-drive/callback',
        maxAge: 600,
      }
    );

    return response;
  } catch {
    return NextResponse.redirect(
      new URL('/?drive=configuration_error', request.url)
    );
  }
}