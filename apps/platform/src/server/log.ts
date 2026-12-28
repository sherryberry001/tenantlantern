import 'server-only';
import pino from 'pino';

export const log = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: { paths: ['*.token', '*.accessToken', '*.authorization', '*.apiKey', '*.secret', 'headers', '*.headers'], censor: '[redacted]' },
});
/** Error details for logs. Only the name and message, since error objects can carry requests with tokens. */
export const reason = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : 'Unknown error').slice(0, 300);
