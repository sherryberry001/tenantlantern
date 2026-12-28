import { redirect } from 'next/navigation';
import { requireViewer } from '@/server/session';

export default async function Home() {
  const v = await requireViewer();
  redirect(v.tenants[0] ? `/t/${v.tenants[0].id}` : '/tenants');
}
