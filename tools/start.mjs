// Starts the production build. The standalone server needs the static files next to it.
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const next = fileURLToPath(new URL('../apps/platform/.next/', import.meta.url)), app = `${next}standalone/apps/platform`;
if (!existsSync(`${app}/server.js`)) { console.error('Run npm run build first.'); process.exit(1); }
cpSync(`${next}static`, `${app}/.next/static`, { recursive: true, force: true });
process.env.PORT ??= '3200';
// Demo mode has no sign-in, so it stays on this computer unless HOSTNAME says otherwise.
process.env.HOSTNAME = process.env.GUARDIAN_HOST ?? 'localhost';
process.env.GUARDIAN_DATA_DIR ??= fileURLToPath(new URL('../data/demo', import.meta.url));
await import(`${app}/server.js`);
