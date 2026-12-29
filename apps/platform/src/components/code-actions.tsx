'use client';
import { Button } from '@lantern/ui';
import { Copy, Download } from 'lucide-react';
import { toast } from './toast';

const download = (content: string, filename: string, type: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = filename; a.click(); URL.revokeObjectURL(a.href); };
export function SaveFile({ content, filename, type, label }: { content: string; filename: string; type: string; label: string }) { return <Button className="no-print" onClick={() => download(content, filename, type)}><Download />{label}</Button>; }
export function CodeActions({ code, filename }: { code: string; filename: string }) {
  const save = () => download(code, filename, 'text/plain');
  return <div className="no-print flex gap-2"><Button onClick={async () => { try { await navigator.clipboard.writeText(code); toast('Copied.'); } catch { toast('Copying was blocked by the browser. Use download instead.', 'error'); } }}><Copy />Copy</Button><Button onClick={save}><Download />Download</Button></div>;
}
