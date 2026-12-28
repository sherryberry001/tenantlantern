import 'server-only';
import { type AssistantAnswer, type AssistantContext, localAnswer, providerContext, redact, SYSTEM_PROMPT, validateAnswer } from '@guardian/core';
import { config, type Config } from './config';
import { log, reason } from './log';

export const aiProvider = () => config().AI_PROVIDER;
/** Both supported providers use the Chat Completions format. No tools are ever offered to the model. */
export function buildRequest(c: Config, question: string, ctx: AssistantContext): { url: string; init: RequestInit } {
  const base = c.AI_ENDPOINT!.replace(/\/+$/, ''), azure = c.AI_PROVIDER === 'azure-openai';
  return {
    url: azure ? `${base}/openai/deployments/${encodeURIComponent(c.AI_MODEL!)}/chat/completions?api-version=${encodeURIComponent(c.AI_API_VERSION ?? '2024-10-21')}` : `${base}/chat/completions`,
    init: {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', ...(azure ? { 'api-key': c.AI_API_KEY! } : { authorization: `Bearer ${c.AI_API_KEY}` }) },
      body: JSON.stringify({ ...(azure ? {} : { model: c.AI_MODEL }), messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: `<assessment>${JSON.stringify(providerContext(ctx))}</assessment>` }, { role: 'user', content: redact(question) }] }),
    },
  };
}
export async function answer(question: string, ctx: AssistantContext, c: Config = config(), send: typeof fetch = fetch): Promise<AssistantAnswer> {
  if (c.AI_PROVIDER === 'none' || !ctx.results.length) return localAnswer(question, ctx);
  const fallback = (notice: string): AssistantAnswer => ({ ...localAnswer(question, ctx), notice });
  try {
    const r = buildRequest(c, question, ctx);
    const res = await send(r.url, { ...r.init, signal: AbortSignal.timeout(45_000) });
    if (!res.ok) throw new Error(`Provider answered ${res.status}`);
    const text = ((await res.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('Empty answer');
    const v = validateAnswer(text, ctx);
    if (!v.ok) return fallback(`${v.reason} It was discarded, and this answer comes from the local rules instead.`);
    return { text, citations: v.citations, engine: 'provider' };
  } catch (e) { log.warn({ reason: reason(e) }, 'AI provider failed'); return fallback('The AI provider did not answer. This answer comes from the local rules instead.'); }
}
