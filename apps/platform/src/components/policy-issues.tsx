import type { PolicyReview } from '@lantern/core';
import { Notice, Panel, Severity } from '@lantern/ui';
import { CodeActions } from './code-actions';

const RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const, SHOWN = 8;
export function PolicyIssues({ review: r, text }: { review: PolicyReview; text: string }) {
  const on = r.rows.filter((p) => p.state === 'On').length, all = r.rows.flatMap((p) => p.issues.map((i) => ({ ...i, policy: p.name, key: `${p.id}${i.text}` }))).sort((a, b) => RANK[a.level] - RANK[b.level] || a.policy.localeCompare(b.policy));
  const line = (i: (typeof all)[number]) => <li key={i.key} className="flex items-start justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block font-medium">{i.policy}</span><span className="block text-sm text-ink-2">{i.text}.</span></span><Severity level={i.level} /></li>;
  return <div className="mb-4 space-y-4">
    <Panel title="Policies to look at" note={`${on} of ${r.rows.length} ${r.rows.length === 1 ? 'policy is' : 'policies are'} on. The file describes all of them in words, for an audit or a handover.`} action={<CodeActions code={text} filename="conditional-access.txt" />}>
      {all.length ? <><ul className="-my-2 divide-y">{all.slice(0, SHOWN).map(line)}</ul>{all.length > SHOWN && <details className="mt-2 border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {all.length - SHOWN} more</summary><ul className="divide-y">{all.slice(SHOWN).map(line)}</ul></details>}</> : <p className="text-sm text-ink-2">Nothing stands out in what could be read. That is not the same as enough protection. See Not protected for that.</p>}
    </Panel>
    {r.gaps.length > 0 && <Notice tone="medium" title="This is not complete">{r.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
  </div>;
}
