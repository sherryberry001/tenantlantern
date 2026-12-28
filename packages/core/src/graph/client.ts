export class GraphError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); this.name = 'GraphError'; }
  /** Graph answers 403 both for missing permissions and for missing licences. The code tells them apart. */
  get unlicensed() { return /NonPremiumTenant|RequestFromNonPremium|LicenseRequired|MissingLicense/i.test(this.code) || /(premium|p1|p2) licen[cs]e|not licensed/i.test(this.message); }
  get forbidden() { return this.status === 401 || this.status === 403; }
}
export interface GraphClientOptions {
  getToken: () => Promise<string>;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  timeoutMs?: number;
}
const ORIGIN = 'https://graph.microsoft.com';

/**
 * Read-only Microsoft Graph client. There is deliberately no way to send anything but GET.
 * Tokens go only to graph.microsoft.com, also when following paging links and report redirects.
 */
export class GraphClient {
  private readonly o: Required<GraphClientOptions>;
  constructor(o: GraphClientOptions) {
    this.o = { fetch: (...a) => fetch(...a), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), maxRetries: 4, timeoutMs: 30_000, ...o };
  }
  private url(path: string) {
    const u = new URL(path.startsWith('https://') ? path : `${ORIGIN}/v1.0${path}`);
    if (u.origin !== ORIGIN) throw new GraphError(0, 'UntrustedHost', 'Refused to send a token outside Microsoft Graph.');
    return u.toString();
  }
  private async send(path: string, headers: Record<string, string> = {}): Promise<Response> {
    const url = this.url(path);
    for (let attempt = 0; ; attempt++) {
      let res: Response | null = null, failure: unknown;
      try {
        res = await this.o.fetch(url, { method: 'GET', redirect: 'manual', headers: { Authorization: `Bearer ${await this.o.getToken()}`, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(this.o.timeoutMs) });
      } catch (e) { failure = e; }
      if (res && (res.ok || (res.status >= 300 && res.status < 400))) return res;
      const retry = !res || res.status === 429 || res.status >= 500;
      if (!retry || attempt >= this.o.maxRetries) {
        if (!res) throw new GraphError(0, 'NetworkError', failure instanceof Error && failure.name === 'TimeoutError' ? 'The request timed out.' : 'The request could not be completed.');
        const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
        throw new GraphError(res.status, body?.error?.code ?? `HTTP${res.status}`, body?.error?.message ?? `Microsoft Graph answered ${res.status}.`);
      }
      const after = Number(res?.headers.get('retry-after'));
      await this.o.sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 120) * 1000 : Math.min(30_000, 500 * 2 ** attempt));
    }
  }
  async get<T>(path: string, headers?: Record<string, string>): Promise<T> { return (await this.send(path, headers)).json() as Promise<T>; }

  /** Follows @odata.nextLink. `complete` is false if the limit was reached before the last page. */
  async list<T>(path: string, o: { max?: number; headers?: Record<string, string> } = {}): Promise<{ items: T[]; complete: boolean }> {
    const max = o.max ?? 50_000, items: T[] = [];
    for (let next: string | undefined = path; next;) {
      const page: { value?: T[]; '@odata.nextLink'?: string } = await this.get(next, o.headers);
      items.push(...(page.value ?? []));
      next = page['@odata.nextLink'];
      if (items.length >= max) return { items: items.slice(0, max), complete: !next && items.length === max };
    }
    return { items, complete: true };
  }

  /** Usage reports redirect to a pre-authenticated download link, which must not receive our token. */
  async report(path: string): Promise<string> {
    const res = await this.send(path);
    const to = res.headers.get('location');
    if (!to) return res.text();
    if (new URL(to).protocol !== 'https:') throw new GraphError(0, 'UntrustedHost', 'The report link is not secure.');
    const file = await this.o.fetch(to, { method: 'GET', signal: AbortSignal.timeout(this.o.timeoutMs) });
    if (!file.ok) throw new GraphError(file.status, 'ReportDownloadFailed', 'The report could not be downloaded.');
    return file.text();
  }
}
export async function mapLimit<T, R>(xs: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, async () => { while (i < xs.length) { const k = i++; out[k] = await fn(xs[k]!); } }));
  return out;
}
