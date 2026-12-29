'use client';
import { type OwnerReview, readAnswers, type ReviewAnswers as Answers } from '@lantern/core';
import { Button, Notice, Panel } from '@lantern/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveReviewAnswers } from '@/server/actions';
import { CodeActions } from './code-actions';
import { toast } from './toast';

const MAX_FILE = 10_000_000;
/** Reads the answered list in the browser. The file is never uploaded. Saving keeps the numbers and who to remove. */
export function ReviewAnswers({ review, tenantId, canEdit }: { review: OwnerReview; tenantId: string; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition();
  const save = (x: Answers) => start(async () => { const r = await saveReviewAnswers(tenantId, review.owner.id, { remove: x.remove.map((k) => k.key), keep: x.keep, unclear: x.unclear.length, unanswered: x.unanswered }); toast(r.error ?? 'Answers saved.', r.error ? 'error' : undefined); router.refresh(); });
  const [a, setA] = useState<Answers | null>(null), [error, setError] = useState('');
  const open = async (f: File | undefined) => {
    if (!f) return;
    const r = f.size > MAX_FILE ? null : readAnswers(review, new Uint8Array(await f.arrayBuffer()));
    setA(r); setError(r ? '' : 'This is not an answered Lantern list. Choose the Excel file you got back from the owner, saved as .xlsx.');
  };
  const table = (rows: (Answers['remove'][number] & { said?: string })[], label: string) => <div className="mt-2 max-h-80 overflow-auto rounded-md border" tabIndex={0} role="region" aria-label={label}><table className="w-full text-left text-sm"><thead><tr className="border-b text-ink-2">{['Name', 'Team or group', rows[0]!.said ? 'Answer' : 'Comment'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} className="border-b align-top last:border-0"><td className="px-3 py-2 font-medium">{r.person}<span className="block text-xs font-normal break-all text-ink-3">{r.email}</span></td><td className="px-3 py-2">{r.space}</td><td className="px-3 py-2">{r.said ?? (r.comment || <span className="text-ink-3">None</span>)}</td></tr>)}</tbody></table></div>;
  return <Panel title="Answers from the owner" note="The file is read in your browser and never uploaded." className="no-print">
    <label className="block text-sm"><span className="mb-1.5 block font-medium">Choose the answered list</span><input type="file" accept=".xlsx" onClick={(e) => { e.currentTarget.value = ''; }} onChange={(e) => void open(e.target.files?.[0])} className="block w-full max-w-md text-sm text-ink-2 file:mr-3 file:h-8 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-line file:bg-surface file:px-3 file:text-sm file:font-medium file:text-ink" /></label>
    <div aria-live="polite">
      {error && <div className="mt-3"><Notice tone="medium">{error}</Notice></div>}
      {a && <div className="mt-4 space-y-4">
        <p className="font-medium">{a.remove.length} to remove, {a.keep} to keep, {a.unclear.length} unclear, {a.unanswered} without an answer.</p>
        {canEdit && a.remove.length + a.keep > 0 && <div className="flex flex-wrap items-center gap-3"><Button variant="primary" disabled={pending} onClick={() => save(a)}>Save the answers</Button><p className="text-sm text-ink-2">Lantern keeps the numbers and who to remove, not the comments. The next assessment checks that the access is gone.</p></div>}
        {a.unknown > 0 && <Notice tone="medium">{a.unknown} {a.unknown === 1 ? 'row is' : 'rows are'} not in this review and {a.unknown === 1 ? 'was' : 'were'} skipped. The person may already be gone, or the file belongs to another owner.</Notice>}
        {a.unclear.length > 0 && <div><h3 className="font-medium">Ask again</h3><p className="text-sm text-ink-2">Lantern only understands yes or no. These are not in the script.</p>{table(a.unclear, 'Unclear answers')}</div>}
        {a.remove.length > 0 && <div><h3 className="font-medium">To remove</h3>{table(a.remove, 'People to remove')}</div>}
      </div>}
    </div>
    {a?.script && <Panel title="Script to review" note="Run it with -WhatIf first. Lantern never runs it." className="mt-4" bodyClass="p-0" action={<CodeActions code={a.script} filename="remove-access-after-review.ps1" />}><pre tabIndex={0} role="region" aria-label="Script" className="max-h-96 overflow-auto p-4 font-mono text-xs">{a.script}</pre></Panel>}
  </Panel>;
}
