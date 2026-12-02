'use client';

import { useActionState } from 'react';
import { saveServiceRequest } from '@/lib/admin/actions';

const STEPS = [
  { value: 'new', label: 'New' },
  { value: 'in_review', label: 'In review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
];

export function RequestStatusForm(props: { id: string; status: string; note: string | null }) {
  const [state, action, pending] = useActionState(saveServiceRequest, null);
  return (
    <form action={action} className="a-form">
      <input type="hidden" name="id" value={props.id} />
      <label className="a-field">
        <span>Status</span>
        <select name="status" defaultValue={props.status}>
          {STEPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      <label className="a-field">
        <span>Private note (only admins see this)</span>
        <textarea name="admin_note" defaultValue={props.note ?? ''} rows={2} />
      </label>
      {state?.error && <p className="a-notice error" role="alert">{state.error}</p>}
      {state?.ok && <p className="a-notice ok" role="status">{state.ok}</p>}
      <div className="a-actions">
        <button className="a-btn small" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}
