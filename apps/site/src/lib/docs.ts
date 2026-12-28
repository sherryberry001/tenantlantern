import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Marked, type Token } from 'marked';
import { createHighlighter } from 'shiki';

const ROOT = join(process.cwd(), '../..');
/** The website renders the files in the repository, so there is one copy of every text. */
export const DOCS = [
  { group: 'Start', items: [['getting-started', 'docs/getting-started.md'], ['installation', 'docs/installation.md'], ['docker', 'docs/docker.md'], ['azure', 'docs/azure.md']] },
  { group: 'Guides', items: [['small-problems-that-meet', 'docs/guides/small-problems-that-meet.md'], ['unknown-is-not-a-pass', 'docs/guides/unknown-is-not-a-pass.md']] },
  { group: 'Live mode', items: [['entra-setup', 'docs/entra-setup.md'], ['permissions', 'docs/permissions.md'], ['connecting-a-tenant', 'docs/connecting-a-tenant.md']] },
  { group: 'Use', items: [['running-assessments', 'docs/running-assessments.md'], ['methodology', 'docs/methodology.md'], ['controls', 'docs/controls.md'], ['ai', 'docs/ai.md'], ['troubleshooting', 'docs/troubleshooting.md']] },
  { group: 'Develop', items: [['architecture', 'ARCHITECTURE.md'], ['control-schema', 'docs/CONTROL_SCHEMA.md'], ['api', 'docs/api.md'], ['threat-model', 'THREAT_MODEL.md'], ['contributing', 'CONTRIBUTING.md'], ['security-policy', 'SECURITY.md'], ['code-of-conduct', 'CODE_OF_CONDUCT.md'], ['release-notes', 'CHANGELOG.md']] },
] as const;
const FILES = new Map<string, string>(DOCS.flatMap((g) => g.items.map(([slug, file]) => [slug, file] as [string, string])));
const SLUG_BY_FILE = new Map([...FILES].map(([s, f]) => [f.split('/').pop()!.toLowerCase(), s]));
export const slugs = [...FILES.keys()];
export const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
export const titleOf = (md: string) => /^# (.+)$/m.exec(md)?.[1] ?? 'Untitled';
const plain = (s: string) => s.replace(/[`*]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
export const anchor = (s: string) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const highlighter = createHighlighter({ langs: ['bash', 'ts', 'powershell'], themes: ['github-light-high-contrast', 'github-dark-default'] });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The input is our own reviewed files, never user content. */
export async function render(md: string): Promise<string> {
  const h = await highlighter;
  const m = new Marked({ gfm: true, renderer: {
    heading({ tokens, depth, text }) { return `<h${depth} id="${anchor(text)}">${this.parser.parseInline(tokens)}</h${depth}>`; },
    link({ href, tokens }) {
      const [file, hash] = href.split('#'), slug = file?.endsWith('.md') && !/^https?:/.test(file) ? SLUG_BY_FILE.get(file.split('/').pop()!.toLowerCase()) : null, body = this.parser.parseInline(tokens);
      return slug ? `<a href="/docs/${slug}${hash ? `#${hash}` : ''}">${body}</a>` : /^https?:/.test(href) ? `<a href="${esc(href)}" rel="noreferrer">${body}</a>` : `<a href="${esc(href)}">${body}</a>`;
    },
    code({ text, lang }) { return lang === 'mermaid' ? '<p>The <a href="/architecture">architecture page</a> has a diagram.</p>' : lang === 'bash' || lang === 'ts' || lang === 'powershell' ? h.codeToHtml(text, { lang, themes: { light: 'github-light-high-contrast', dark: 'github-dark-default' }, defaultColor: 'light-dark()' }) : `<pre tabindex="0"><code>${esc(text)}</code></pre>`; },
    table(t) { const c = (x: { tokens: Token[] }, tag: string): string => `<${tag}>${this.parser.parseInline(x.tokens).replace(/<code>[^<]*<\/code>/g, (m) => m.replace(/(?<!<)[./](?=\w)/g, '$&<wbr>'))}</${tag}>`; return `<div class="table-scroll" tabindex="0" role="region" aria-label="Table: ${esc(plain(t.header.map((x) => x.text).join(', ')))}, starting with ${esc(plain(t.rows[0]?.[0]?.text ?? ''))}"><table><thead><tr>${t.header.map((x) => c(x, 'th')).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((x) => c(x, 'td')).join('')}</tr>`).join('')}</tbody></table></div>`; },
  } });
  return m.parse(md.replace(/<!--[\s\S]*?-->/g, ''), { async: false }) as string;
}
export function doc(slug: string) {
  const file = FILES.get(slug);
  if (!file) return null;
  const md = read(file);
  return { slug, file, md, title: titleOf(md), sections: [...md.replace(/```[\s\S]*?```/g, '').matchAll(/^## (.+)$/gm)].map((x) => ({ id: anchor(x[1]!), title: plain(x[1]!) })) };
}
export const tree = () => DOCS.map((g) => ({ group: g.group, items: g.items.map(([slug]) => { const d = doc(slug)!; return { slug, title: d.title, text: plain(d.md.replace(/```[\s\S]*?```/g, ' ').replace(/<!--[\s\S]*?-->/g, '')).replace(/[#>|-]+/g, ' ').replace(/\s+/g, ' ').toLowerCase() }; }) }));
