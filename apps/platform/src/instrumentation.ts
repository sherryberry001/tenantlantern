export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { config } = await import('./server/config');
  const c = config(); // fail at startup, not on the first request
  if (c.GUARDIAN_WORKER === 'on') { const [{ startWorker }, { getDb }] = await Promise.all([import('./server/jobs'), import('./server/db')]); startWorker(getDb); }
}
