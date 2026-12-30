import type { AccountKind, Datasets } from './types';

/** What an account can be marked as, for the ones that are not simply a person. */
export const ACCOUNT_KINDS: Record<AccountKind, { label: string; /** After "is" or "It is". */ is: string; effect: string }> = {
  emergency: { label: 'Emergency account', is: 'an emergency account', effect: 'Listed under Privileged with what is missing, planned as an exception from MFA policies, and never called unused.' },
  service: { label: 'Used by a system', is: 'used by a system', effect: 'Does not count as an active owner, and is never suggested as one. What if points out that a system cannot answer an MFA question.' },
  shared: { label: 'Shared by several people', is: 'shared by several people', effect: 'Does not count as an active owner, and is never suggested as one. It can be turned off and still be in use, like a shared mailbox.' },
  test: { label: 'Test account', is: 'a test account', effect: 'Does not count as an active owner, and is never suggested as one.' },
};
export const isAccountKind = (x: unknown): x is AccountKind => typeof x === 'string' && Object.hasOwn(ACCOUNT_KINDS, x);

/** A copy where the marked accounts say what they are for. The collected evidence stays as it was, and no control or score uses this. */
export function withKinds(d: Datasets, kinds: Record<string, AccountKind> | undefined): Datasets {
  if (!kinds || !d.users?.data || !d.users.data.some((u) => isAccountKind(kinds[u.id]))) return d;
  return { ...d, users: { ...d.users, data: d.users.data.map((u) => (isAccountKind(kinds[u.id]) ? { ...u, kind: kinds[u.id] } : u)) } };
}
