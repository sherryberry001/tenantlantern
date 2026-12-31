import type { DatasetKey, DatasetStatus, PriceList } from '@lantern/core';

export interface DemoProfile {
  id: string;
  name: string;
  domain: string;
  industry: string;
  seed: number;
  members: number;
  guests: number;
  groups: string[];
  /** Weaknesses that exist in the starting state. */
  problems: string[];
  /** One of the administrators has an account of their own for it. */
  adminAccount?: true;
  /** One of the administrators is an account that nobody's name is on. */
  sharedAdmin?: true;
  /** Fixes already made, by history step (1 is oldest). */
  fixed: Record<string, number>;
  skus: { part: string; enabled: number; share: number; plans: string[] }[];
  prices: PriceList;
  gaps: Partial<Record<DatasetKey, { status: DatasetStatus; detail: string }>>;
}
export const HISTORY_STEPS = 6;

const P1 = 'AAD_PREMIUM', P2 = 'AAD_PREMIUM_P2';
/** All organisations, people and prices are invented. Domains use the reserved .example suffix. */
export const PROFILES: DemoProfile[] = [
  {
    id: '7a1d0c52-3f64-4b0e-9a11-0d5e6c2b8f01', name: 'Alder & Finch Logistics', domain: 'alderfinch.example', industry: 'Transport and logistics', seed: 4107,
    members: 148, guests: 34,
    groups: ['Fleet Operations', 'Customs and Compliance', 'Board Papers', 'Warehouse North', 'Warehouse South', 'Finance', 'People Team', 'Carrier Partners', 'Tender 2027', 'IT Service Desk', 'Marketing', 'Health and Safety', 'Driver Handbook', 'M&A Project Heron', 'Customer Claims', 'Social Club', 'Route Planning', 'Procurement'],
    problems: ['ID-001', 'ID-002', 'ID-003', 'ID-004', 'ID-005', 'ID-006', 'ID-007', 'ID-008', 'PA-001', 'PA-002', 'PA-003', 'PA-004', 'PA-007', 'CA-001', 'CA-002', 'CA-003', 'CA-004', 'CA-005', 'CA-006', 'CA-007', 'APP-001', 'APP-002', 'APP-003', 'APP-004', 'APP-005', 'APP-006', 'APP-007', 'SP-001', 'SP-002', 'SP-003', 'SP-004', 'SP-005', 'SP-006', 'SP-007', 'SP-008', 'SP-009', 'SP-010', 'DG-001', 'DG-002', 'LI-001', 'LI-002', 'LI-003', 'LI-004', 'MO-001', 'MO-002', 'EM-002', 'EM-003'],
    fixed: { 'CA-002': 2, 'SP-004': 2, 'APP-001': 3, 'CA-001': 4, 'CA-003': 4, 'MO-001': 5, 'APP-002': 5, 'SP-006': 5 },
    skus: [{ part: 'SPE_E3', enabled: 160, share: 0.96, plans: ['EXCHANGE_S_ENTERPRISE', 'SHAREPOINTENTERPRISE', P1] }, { part: 'AAD_PREMIUM_P2', enabled: 160, share: 0.95, plans: [P2] }, { part: 'EMS', enabled: 25, share: 0.12, plans: [P1] }, { part: 'Microsoft_365_Copilot', enabled: 40, share: 0.22, plans: ['M365_COPILOT_APPS'] }, { part: 'VISIOCLIENT', enabled: 20, share: 0.06, plans: ['VISIO_CLIENT_SUBSCRIPTION', 'ONEDRIVE_BASIC'] }],
    prices: { SPE_E3: 36, AAD_PREMIUM_P2: 9, EMS: 10.6, Microsoft_365_Copilot: 30, VISIOCLIENT: 15 }, gaps: {},
  },
  {
    id: 'c3b8e9a4-52d7-4f1c-8e06-9b7f1d4a2c02', name: 'Brightwater Clinics', domain: 'brightwater.example', industry: 'Healthcare', seed: 8821, sharedAdmin: true,
    members: 86, guests: 11,
    groups: ['Clinical Governance', 'Reception', 'Patient Safety', 'Rota Planning', 'Finance and Payroll', 'Research Partners', 'Estates', 'All Staff News', 'Training', 'Practice Managers', 'Data Protection'],
    problems: ['ID-002', 'ID-003', 'ID-005', 'ID-007', 'PA-003', 'CA-004', 'CA-005', 'APP-003', 'APP-004', 'APP-006', 'SP-003', 'SP-005', 'SP-007', 'SP-008', 'DG-001', 'LI-001', 'LI-002', 'ID-001', 'PA-001', 'APP-002', 'SP-002', 'SP-001', 'CA-001', 'EM-003'],
    fixed: { 'CA-001': 2, 'SP-001': 3, 'PA-001': 3, 'APP-002': 4, 'SP-002': 4, 'ID-001': 5, 'EM-003': 5 },
    skus: [{ part: 'SPB', enabled: 95, share: 0.98, plans: ['EXCHANGE_S_STANDARD', 'SHAREPOINTSTANDARD', P1] }, { part: 'POWER_BI_PRO', enabled: 12, share: 0.08, plans: ['BI_AZURE_P2', 'EXCHANGE_S_FOUNDATION'] }],
    prices: { SPB: 22, POWER_BI_PRO: 14 },
    gaps: { riskyUsers: { status: 'unlicensed', detail: 'Entra ID P2 is not available' }, siteSharing: { status: 'not_collected', detail: 'The sharing links tier is off' }, alerts: { status: 'not_collected', detail: 'The risk signals tier is off' } },
  },
  {
    id: 'e5f2a7b6-18c9-4d3a-b2f4-6c8d0e1f3a03', name: 'Kestrel Engineering', domain: 'kestreleng.example', industry: 'Industrial engineering', seed: 1553, adminAccount: true,
    members: 212, guests: 58,
    groups: ['Project Osprey', 'Project Merlin', 'CAD Library', 'Quality', 'Bid Team', 'Supplier Portal', 'Site Safety', 'Field Service', 'Management', 'R&D Turbines', 'Works Council', 'IT', 'Export Control', 'Finance', 'Graduate Programme', 'Quality Team', 'Customer Documentation'],
    problems: ['ID-001', 'ID-002', 'ID-003', 'ID-004', 'ID-006', 'ID-007', 'ID-008', 'PA-001', 'PA-002', 'PA-003', 'PA-004', 'PA-005', 'PA-006', 'PA-007', 'CA-001', 'CA-002', 'CA-003', 'CA-005', 'CA-007', 'APP-001', 'APP-002', 'APP-004', 'APP-005', 'APP-006', 'APP-007', 'SP-001', 'SP-002', 'SP-003', 'SP-004', 'SP-005', 'SP-006', 'SP-007', 'SP-008', 'SP-009', 'SP-010', 'SP-011', 'DG-001', 'DG-002', 'LI-001', 'LI-002', 'LI-003', 'MO-001', 'EM-001', 'EM-002', 'EM-003'],
    fixed: { 'ID-008': 3, 'SP-004': 5 },
    skus: [{ part: 'SPE_E5', enabled: 130, share: 0.55, plans: ['EXCHANGE_S_ENTERPRISE', 'SHAREPOINTENTERPRISE', P1, P2] }, { part: 'SPE_E3', enabled: 110, share: 0.48, plans: ['EXCHANGE_S_ENTERPRISE', 'SHAREPOINTENTERPRISE', P1] }, { part: 'PROJECTPROFESSIONAL', enabled: 40, share: 0.1, plans: ['PROJECT_CLIENT_SUBSCRIPTION', 'SHAREPOINTENTERPRISE'] }],
    prices: { SPE_E5: 57, SPE_E3: 36, PROJECTPROFESSIONAL: 30 },
    gaps: { alerts: { status: 'forbidden', detail: 'SecurityAlert.Read.All is not granted' } },
  },
];
