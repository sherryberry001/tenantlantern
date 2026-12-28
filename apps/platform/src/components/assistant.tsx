'use client';
import type { AssistantAnswer } from '@guardian/core/assistant';
import { Button, fieldClass, Pill } from '@guardian/ui';
import { LoaderCircle, SendHorizontal } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';

const START = ['Give me an executive summary', 'What should I fix first?', 'Are we ready for Copilot?', 'Which risks connect?', 'What could not be assessed?', 'Explain PA-002'];
/** Renders the few text marks the answers use. Nothing is ever inserted as HTML. */
function rich(text: string, base: string): ReactNode[] {
  return text.split('\n').map((l, i) => <Fragment key={i}>{i > 0 && <br />}{l.split(/(\*\*[^*]+\*\*|\[[A-Z]{2,3}-\d{3}\]|https:\/\/learn\.microsoft\.com\/\S+)/).map((p, k) => { const id = /^\[([A-Z]{2,3}-\d{3})\]$/.exec(p)?.[1]; return p.startsWith('**') ? <strong key={k}>{rich(p.slice(2, -2), base)}</strong> : id ? <Link key={k} href={`${base}/findings/${id}`} className="font-mono text-xs text-accent hover:underline">{id}</Link> : p.startsWith('https://') ? <a key={k} href={p} target="_blank" rel="noreferrer" className="break-all text-accent hover:underline">Microsoft Learn</a> : p; })}</Fragment>);
}
export function Assistant({ tenantId, base }: { tenantId: string; base: string }) {
  const [log, setLog] = useState<{ q: string; a: AssistantAnswer | null; error?: string }[]>([]), [q, setQ] = useState(''), end = useRef<HTMLDivElement>(null);
  const busy = log.at(-1)?.a === null && !log.at(-1)?.error;
  useEffect(() => { if (log.length) end.current?.scrollIntoView({ block: 'end' }); }, [log]);
  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    setQ(''); setLog((l) => [...l, { q: question, a: null }]);
    let next: { a: AssistantAnswer | null; error?: string };
    try { const r = await fetch(`/api/t/${tenantId}/assistant`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) }); const j = await r.json(); next = r.ok ? { a: j as AssistantAnswer } : { a: null, error: j.error ?? 'No answer.' }; }
    catch { next = { a: null, error: 'The server could not be reached.' }; }
    setLog((l) => [...l.slice(0, -1), { q: question, ...next }]);
  };
  return (
    <div className="rounded-lg border bg-surface">
      <div className="min-h-64 space-y-6 p-4" aria-live="polite">
        {!log.length && <div><p className="mb-3 text-ink-2">Try one of these, or ask about any control ID.</p><div className="flex flex-wrap gap-2">{START.map((s) => <Button key={s} onClick={() => void ask(s)}>{s}</Button>)}</div></div>}
        {log.map((m, i) => <div key={i}><p className="mb-2 font-semibold">{m.q}</p>{m.error ? <p className="text-critical">{m.error}</p> : m.a ? <><div className="leading-relaxed break-words text-ink-2 [&_strong]:text-ink">{rich(m.a.text, base)}</div><div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-3"><Pill>{m.a.engine === 'local' ? 'Local rules' : 'AI provider'}</Pill>{m.a.notice}{m.a.engine === 'provider' && 'Check important answers against the evidence.'}</div></> : <LoaderCircle className="size-4 animate-spin text-ink-3" aria-label="Working" />}</div>)}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} className="flex gap-2 border-t p-3"><input aria-label="Your question" value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} placeholder="Ask about this assessment" className={fieldClass} /><Button type="submit" variant="primary" disabled={!q.trim() || busy} aria-label="Ask"><SendHorizontal /></Button></form>
    </div>
  );
}
