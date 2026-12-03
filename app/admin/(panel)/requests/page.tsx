import { redirect } from 'next/navigation';

// Service requests now live in the combined Messages list.
export default function RequestsPage() {
  redirect('/admin/messages?form=service');
}
