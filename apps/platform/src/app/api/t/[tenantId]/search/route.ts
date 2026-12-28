import { datasetsOf, assessment } from '@/server/repo';
import { requireTenant } from '@/server/session';

export async function GET(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const c = await requireTenant((await params).tenantId), q = (new URL(req.url).searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 80);
  if (q.length < 2) return Response.json([]);
  const d = await c.run(async (tx) => { const a = await assessment(tx); return a ? datasetsOf(tx, a.id) : null; });
  if (!d) return Response.json([]);
  const b = `/t/${c.tenant.id}`, has = (...s: string[]) => s.some((x) => x.toLowerCase().includes(q)), at = (p: string, n: string) => `${b}${p}${p.includes('?') ? '&' : '?'}q=${encodeURIComponent(n)}`;
  const hits = [
    ...(d.users.data ?? []).filter((u) => has(u.displayName, u.userPrincipalName)).map((u) => ({ type: u.userType === 'Guest' ? 'Guest' : 'User', name: u.displayName, detail: u.userPrincipalName, href: at(u.userType === 'Guest' ? '/identity?view=guests' : '/identity?view=users', u.userPrincipalName) })),
    ...(d.groups.data ?? []).filter((g) => has(g.displayName)).map((g) => ({ type: 'Group', name: g.displayName, detail: g.visibility, href: at('/sharepoint?view=groups', g.displayName) })),
    ...(d.servicePrincipals.data ?? []).filter((s) => !s.microsoftFirstParty && has(s.displayName)).map((s) => ({ type: 'App', name: s.displayName, detail: s.publisher ?? '', href: at('/identity?view=apps', s.displayName) })),
  ];
  return Response.json(hits.slice(0, 12));
}
