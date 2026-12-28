'use client';
import { Button } from '@guardian/ui';
import { Copy, Download } from 'lucide-react';
import { toast } from './toast';

export function CodeActions({ code, filename }: { code: string; filename: string }) {
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' })); a.download = filename; a.click(); URL.revokeObjectURL(a.href); };
  return <div className="no-print flex gap-2"><Button onClick={async () => { try { await navigator.clipboard.writeText(code); toast('Copied.'); } catch { toast('Copying was blocked by the browser. Use download instead.', 'error'); } }}><Copy />Copy</Button><Button onClick={save}><Download />Download</Button></div>;
}
