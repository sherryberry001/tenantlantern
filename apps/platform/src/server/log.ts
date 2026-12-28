import 'server-only';
import pino from 'pino';

export const log = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: { paths: ['*.token', '*.accessToken', '*.authorization', '*.apiKey', '*.secret', 'headers', '*.headers'], censor: '[redacted]' },
});
/** Error details for logs. Only the name and message, since error objects can carry requests with tokens. */
export const reason = (e: unknown): string => {
  if (!(e instanceof Error)) return 'Unknown error';
  // A failed query lists its values, which can be names. The database error below it says what went wrong.
  if (e.message.startsWith('Failed query')) return `Database: ${e.cause instanceof Error ? e.cause.message : 'query failed'}`.slice(0, 300);
  return (e.name === 'Error' ? e.message : `${e.name}: ${e.message}`).slice(0, 300);
};
