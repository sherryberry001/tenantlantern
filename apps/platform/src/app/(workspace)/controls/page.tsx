import { CATEGORY_LABELS, CONTROLS, hasScript } from '@guardian/core';
import { PageHeader } from '@guardian/ui';
import { DataTable } from '@/components/data-table';

export const metadata = { title: 'Control library' };
export default function Controls() {
  return <><PageHeader title="Control library" lead={`${CONTROLS.length} controls. Each one is a small, tested function that anyone can read, question or improve.`} /><DataTable name="controls" columns={[{ key: 'title', label: 'Control', wide: true }, { key: 'id', label: 'ID', kind: 'mono' }, { key: 'sev', label: 'Severity', kind: 'severity', filter: true }, { key: 'cat', label: 'Area', filter: true, hideOnMobile: true }, { key: 'lic', label: 'Extra licence', hideOnMobile: true }, { key: 'cop', label: 'Copilot', kind: 'pill', filter: true, tones: { Yes: 'accent' }, hideOnMobile: true }, { key: 'ps', label: 'Script', kind: 'pill', filter: true, hideOnMobile: true }]} rows={CONTROLS.map((c) => ({ id: c.id, href: `/controls/${c.id}`, cells: { title: c.title, id: c.id, sev: c.severity, cat: CATEGORY_LABELS[c.category], lic: c.licence ?? null, cop: c.copilot ? 'Yes' : 'No', ps: hasScript(c.id) ? 'Yes' : 'No' } }))} /></>;
}
