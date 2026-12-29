// Starts the production build. The standalone server needs the static files next to it.
import { existsSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const next = fileURLToPath(new URL('../apps/platform/.next/', import.meta.url)), app = `${next}standalone/apps/platform`;
if (!existsSync(`${app}/server.js`)) { console.error('Run npm run build first.'); process.exit(1); }
// Not cpSync: it can crash Node on Windows when the path has a letter like å.
await cp(`${next}static`, `${app}/.next/static`, { recursive: true, force: true });
process.env.PORT ??= '3200';
// Demo mode has no sign-in, so it stays on this computer unless HOSTNAME says otherwise.
process.env.HOSTNAME = process.env.LANTERN_HOST ?? 'localhost';
process.env.LANTERN_DATA_DIR ??= fileURLToPath(new URL('../data/demo', import.meta.url));
// Windows refuses a plain drive path here, so it has to be a file URL.
await import(pathToFileURL(`${app}/server.js`).href);
