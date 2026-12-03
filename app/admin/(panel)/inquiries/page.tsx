import { redirect } from 'next/navigation';

// Contact form inquiries now live in the combined Messages list.
export default function InquiriesPage() {
  redirect('/admin/messages?form=contact');
}
