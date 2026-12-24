import { NextRequest, NextResponse } from 'next/server';
import { shopMinute, simulateDay } from '@/lib/admin/visitor-simulation';
import { rpc, type SupabaseTarget } from '@/lib/supabase/rest';

// Storefront and authorised test heartbeats share a browser ID, not a presence table.
export function visitorSession(request: NextRequest): string | NextResponse {
  const id = request.cookies.get('cl_live')?.value;
  if (id && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)) return id;

  // Only count the browser once it confirms receipt. Blocked cookies must not inflate the count.
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set('cl_live', crypto.randomUUID(), {
    httpOnly: true, sameSite: 'strict', secure: request.nextUrl.protocol === 'https:', path: '/api/live',
  });
  return response;
}

type TestSnapshot = {
  serverTime: number;
  actual: number;
  testers: number;
  activeMinutes: number[];
};

// Pass null for read-only access. Only the authenticated test route may register a tester.
export async function visitorSnapshot(db: SupabaseTarget, testerId: string | null) {
  const { actual, testers, serverTime, activeMinutes } = await rpc<TestSnapshot>(
    db, 'storefront_test_snapshot', { browser_id: testerId },
  );
  const { date, minute } = shopMinute(serverTime);
  const readings = simulateDay(date, activeMinutes);
  const simulated = readings[minute];
  return { actual, testers, serverTime, date, minute, readings, simulated, combined: actual + simulated };
}
