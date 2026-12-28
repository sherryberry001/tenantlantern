import 'server-only';
import { z } from 'zod';

const blank = (v: unknown) => (v === '' ? undefined : v);
const opt = z.preprocess(blank, z.string().optional());
const schema = z.object({
  GUARDIAN_MODE: z.preprocess(blank, z.enum(['demo', 'live']).default('demo')),
  GUARDIAN_BASE_URL: z.preprocess(blank, z.url().default('http://localhost:3200')),
  DATABASE_URL: opt,
  GUARDIAN_DATA_DIR: z.preprocess(blank, z.string().default('./data/demo')),
  SESSION_SECRET: opt,
  GUARDIAN_WORKER: z.preprocess(blank, z.enum(['on', 'off']).default('on')),
  ENTRA_SIGNIN_CLIENT_ID: opt, ENTRA_SIGNIN_CLIENT_SECRET: opt, ENTRA_HOME_TENANT_ID: opt,
  ENTRA_COLLECTOR_CLIENT_ID: opt, ENTRA_COLLECTOR_CERT_PATH: opt, ENTRA_COLLECTOR_CERT_THUMBPRINT: opt,
  AI_PROVIDER: z.preprocess(blank, z.enum(['none', 'azure-openai', 'openai-compatible']).default('none')),
  AI_ENDPOINT: opt, AI_API_KEY: opt, AI_MODEL: opt, AI_API_VERSION: opt,
}).superRefine((v, ctx) => {
  const need = (keys: (keyof typeof v)[], why: string) => keys.filter((k) => !v[k]).forEach((k) => ctx.addIssue({ code: 'custom', path: [k], message: `is required ${why}` }));
  if (v.GUARDIAN_MODE === 'live') {
    need(['DATABASE_URL', 'SESSION_SECRET', 'ENTRA_SIGNIN_CLIENT_ID', 'ENTRA_SIGNIN_CLIENT_SECRET', 'ENTRA_HOME_TENANT_ID', 'ENTRA_COLLECTOR_CLIENT_ID', 'ENTRA_COLLECTOR_CERT_PATH', 'ENTRA_COLLECTOR_CERT_THUMBPRINT'], 'in live mode');
    if (v.SESSION_SECRET && v.SESSION_SECRET.length < 32) ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'must be at least 32 characters' });
    if (!v.GUARDIAN_BASE_URL.startsWith('https://') && !v.GUARDIAN_BASE_URL.startsWith('http://localhost')) ctx.addIssue({ code: 'custom', path: ['GUARDIAN_BASE_URL'], message: 'must use https' });
  }
  if (v.AI_PROVIDER !== 'none') { need(['AI_ENDPOINT', 'AI_API_KEY', 'AI_MODEL'], 'when an AI provider is set'); if (v.AI_ENDPOINT && !/^https:\/\/|^http:\/\/localhost/.test(v.AI_ENDPOINT)) ctx.addIssue({ code: 'custom', path: ['AI_ENDPOINT'], message: 'must use https' }); }
});
export type Config = z.infer<typeof schema>;
export function parseConfig(env: Record<string, string | undefined>): Config {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(`Invalid configuration:\n${r.error.issues.map((i) => `- ${i.path.join('.')} ${i.message}`).join('\n')}`);
  return r.data;
}
let cached: Config | undefined;
export const config = () => (cached ??= parseConfig(process.env));
export const isDemo = () => config().GUARDIAN_MODE === 'demo';
