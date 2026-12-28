import { Skeleton } from '@guardian/ui';

export default function Loading() {
  return <div role="status" aria-label="Loading"><Skeleton className="h-7 w-56" /><Skeleton className="mt-2 h-4 w-96 max-w-full" /><Skeleton className="mt-6 h-24" /><div className="mt-4 grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div></div>;
}
