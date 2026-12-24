import { NextRequest, NextResponse } from 'next/server';
import { getAdmin } from '@/lib/admin/auth';
import { visitorSession, visitorSnapshot } from '@/lib/storefront/presence';
import { adminSupabase } from '@/lib/supabase/rest';

export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') !== 'same-origin' || request.headers.get('x-storefront') !== 'live') {
    return new Response(null, { status: 403 });
  }

  try {
    if (!(await getAdmin())) return new Response(null, { status: 403 });
    const db = adminSupabase();
    if (!db) return new Response(null, { status: 503 });

    const monitor = request.nextUrl.searchParams.get('monitor') === '1';
    const id = monitor ? null : visitorSession(request);
    if (id !== null && typeof id !== 'string') return id;

    return NextResponse.json(await visitorSnapshot(db, id), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
