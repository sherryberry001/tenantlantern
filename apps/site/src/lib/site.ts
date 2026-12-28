import { PRODUCT } from '@guardian/core/product';

const env = (v: string | undefined) => (v && /^https?:\/\//.test(v) ? v.replace(/\/+$/, '') : null);
/** Set when the project is published. Until then the site shows no dead links. */
export const SITE = { url: env(process.env.NEXT_PUBLIC_SITE_URL) ?? 'http://localhost:3210', repository: env(process.env.NEXT_PUBLIC_REPOSITORY_URL), demo: env(process.env.NEXT_PUBLIC_DEMO_URL), name: PRODUCT.name };
export const demoHref = SITE.demo ?? '/docs/getting-started';
export const NAV = [['/product', 'Product'], ['/features', 'Features'], ['/security', 'Security'], ['/docs', 'Docs'], ['/community', 'Community']] as const;
export const FOOTER = [
  ['Product', [['/product', 'Overview'], ['/features', 'Features'], ['/architecture', 'Architecture'], ['/roadmap', 'Roadmap'], ['/changelog', 'Changelog']]],
  ['Resources', [['/docs', 'Documentation'], ['/docs/controls', 'Control reference'], ['/docs/permissions', 'Permissions'], ['/docs/methodology', 'Methodology']]],
  ['Project', [['/about', 'About'], ['/community', 'Community'], ['/security', 'Security'], ['/licence', 'Licence'], ['/privacy', 'Privacy'], ['/terms', 'Terms']]],
] as const;
