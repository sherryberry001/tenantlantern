import { type Datasets, signInTest } from '@lantern/core';
import { Notice, Panel, Pill } from '@lantern/ui';
import Link from 'next/link';
import { DataTable } from './data-table';

const TONE = { Blocked: 'muted', 'Asks for more': 'good', 'Password is enough': 'high', 'Not known': 'medium' } as const;
export function SigningIn({ datasets, id, base }: { datasets: Datasets; id: string; base: string }) {
  const t = signInTest(datasets, id.split(':')[1]!);
  if (!t) return <Notice tone="medium" title="This could not be worked out">Lantern needs Conditional Access policies or security defaults for that.</Notice>;
  return <>
    {t.closed && <Notice title="Cannot sign in now">{t.closed}</Notice>}
    {t.gaps.length > 0 && <Notice tone="medium" title="This answer is not complete">{t.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    {t.watch.length > 0 && <Notice tone="medium" title="Watch out">{t.watch.map((w) => <span key={w} className="block">{w}.</span>)}</Notice>}
    <Panel title="With the right password" note="What happens next, depending on how the person signs in."><ul className="-my-3 divide-y">{t.ways.map((w) => <li key={w.title} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[15rem_minmax(0,1fr)]"><span className="font-medium">{w.title}</span><span className="min-w-0"><Pill tone={TONE[w.result]}>{w.result}</Pill><span className="mt-1 block text-sm">{w.detail}.</span>{w.by.length > 0 && <span className="block text-sm text-ink-3">{w.by.join(', ')}</span>}</span></li>)}</ul></Panel>
    {t.policies.length > 0 && <DataTable key={id} name="sign-in-policies" columns={[{ key: 'name', label: 'Policy' }, { key: 'fit', label: 'This account', kind: 'pill', filter: true, tones: { Exception: 'high', Applies: 'good', 'Applies sometimes': 'low', 'Not known': 'medium', 'Only reports': 'medium' } }, { key: 'why', label: 'Why', wide: true }]} rows={t.policies.map((p) => ({ id: p.id, cells: { name: p.name, fit: p.fit, why: p.why } }))} />}
    <Notice>Worked out from the policies in the latest assessment. It is not a real sign-in. Places, devices and risk are not known here, so policies that depend on them are only in the table. Lantern does not see MFA that is turned on per user in the old way.{t.guest && ' A guest can have done MFA at home, if you trust that.'} The <Link href={`${base}/identity?view=access`} className="underline">Conditional Access page</Link> has every policy in words.</Notice>
  </>;
}
