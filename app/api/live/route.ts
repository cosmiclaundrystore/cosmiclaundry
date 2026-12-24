import { NextRequest, NextResponse } from 'next/server';
import { visitorSession, visitorSnapshot } from '@/lib/storefront/presence';
import { adminSupabase, rpc, type SupabaseTarget } from '@/lib/supabase/rest';

// One shared simulation sample per minute. Always register the real heartbeat separately.
let sample: { minute: number; value: number } | undefined;

async function simulatedCount(db: SupabaseTarget) {
  if (sample?.minute === Math.floor(Date.now() / 60000)) return sample.value;
  const { serverTime, simulated } = await visitorSnapshot(db, null);
  sample = { minute: Math.floor(serverTime / 60000), value: simulated };
  return simulated;
}

export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') !== 'same-origin' || request.headers.get('x-storefront') !== 'live') {
    return new Response(null, { status: 403 });
  }

  const id = visitorSession(request);
  if (typeof id !== 'string') return id;
  const db = adminSupabase();
  if (!db) return new Response(null, { status: 503 });
  try {
    const [count, simulated] = await Promise.all([
      rpc<number>(db, 'storefront_live_count', { browser_id: id }),
      simulatedCount(db).catch(() => null),
    ]);
    return NextResponse.json({ count, simulated }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
