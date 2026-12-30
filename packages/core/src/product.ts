/** The working title lives here only. Import it; never hard-code the name in UI or docs code. */
export const PRODUCT = {
  name: 'TenantLantern',
  shortName: 'Lantern',
  version: '0.31.0',
  tagline: 'See how Microsoft 365 risks connect, and what to fix first.',
  disclaimer:
    'Independent open-source project. Not affiliated with, endorsed by or certified by Microsoft.',
} as const;

/** Bumped whenever control logic or scoring changes, and stored with every assessment. */
export const ENGINE_VERSION = '1.0.0';
