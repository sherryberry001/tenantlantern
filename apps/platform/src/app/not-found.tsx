import { buttonClass, Empty } from '@guardian/ui';
import { SearchX } from 'lucide-react';
import Link from 'next/link';

export default function NotFound() { return <main className="grid min-h-dvh place-items-center"><h1 className="sr-only">Page not found</h1><Empty icon={SearchX} title="Page not found" action={<Link href="/" className={buttonClass('secondary')}>Go to the dashboard</Link>}>The page does not exist, or you do not have access to it.</Empty></main>; }
