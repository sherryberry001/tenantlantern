'use client';
import { Button, Empty } from '@guardian/ui';
import { TriangleAlert } from 'lucide-react';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Empty icon={TriangleAlert} title="This page could not be shown" action={<Button onClick={reset}>Try again</Button>}>Your data is not affected.{error.digest && <> Quote reference {error.digest} if you report the problem.</>}</Empty>;
}
