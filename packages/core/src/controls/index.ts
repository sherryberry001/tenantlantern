import type { Control } from '../types';
import { applicationControls } from './applications';
import { conditionalAccessControls } from './conditional-access';
import { emailControls } from './email';
import { identityControls } from './identity';
import { operationsControls } from './operations';
import { privilegedControls } from './privileged';
import { sharepointControls } from './sharepoint';

/** To add a control, define it in the matching file. docs/CONTROL_SCHEMA.md describes every field. */
export const CONTROLS: Control[] = [
  ...identityControls, ...privilegedControls, ...conditionalAccessControls,
  ...applicationControls, ...sharepointControls, ...emailControls, ...operationsControls,
];
export const CONTROL_BY_ID = new Map(CONTROLS.map((c) => [c.id, c]));
export * from './helpers';
export { privilegedUsers } from './privileged';
export { SHARING_LABEL } from './sharepoint';
export { isFreeSku, licensedButUnused, overlappingLicences, OVERLAPS, SKU_NAMES, skuName } from './operations';
