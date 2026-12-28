import Link from 'next/link';
import { Title, Wrap } from '@/components/parts';

export default function NotFound() { return <><Title lead="The page may have moved.">Page not found</Title><Wrap className="pb-24"><Link href="/" className="font-medium text-accent hover:underline">Go to the start page</Link></Wrap></>; }
