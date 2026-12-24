import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/admin/auth';
import { VisitorSimulation } from './visitor-simulation';

export const metadata: Metadata = { title: 'Visitor simulation' };

export default async function VisitorsPage() {
  await requireAdmin();
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Visitor simulation</h1>
          <p>The shop shows the total with a live and simulated breakdown. All times are in Sri Lanka.</p>
        </div>
      </div>
      <VisitorSimulation />
    </>
  );
}
