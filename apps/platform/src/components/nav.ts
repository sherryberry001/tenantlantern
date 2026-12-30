import { type LucideIcon, Bot, Building2, CalendarClock, ClipboardCheck, FileText, FlaskConical, Gauge, History, KeyRound, LibraryBig, ListChecks, ListTodo, Mail, MessageCircleQuestion, Newspaper, Radar, Receipt, ScrollText, Settings, Share2, ShieldAlert, Sparkles, TerminalSquare, Timer, Waypoints } from 'lucide-react';

export const NAV: { group: string; items: { path: string; label: string; icon: LucideIcon }[] }[] = [
  { group: 'Overview', items: [
    { path: '', label: 'Dashboard', icon: Gauge }, { path: '/briefing', label: 'Briefing', icon: Newspaper }, { path: '/coming-up', label: 'Coming up', icon: CalendarClock }, { path: '/findings', label: 'Security scanner', icon: Radar }, { path: '/graph', label: 'Intelligence graph', icon: Waypoints }, { path: '/remediation', label: 'Remediation', icon: ListChecks }, { path: '/ask', label: 'Who to ask', icon: MessageCircleQuestion }, { path: '/what-if', label: 'What if', icon: FlaskConical },
  ] },
  { group: 'Areas', items: [
    { path: '/identity', label: 'Identity', icon: KeyRound }, { path: '/sharepoint', label: 'SharePoint', icon: Share2 }, { path: '/email', label: 'Email domains', icon: Mail }, { path: '/copilot', label: 'Copilot readiness', icon: Sparkles }, { path: '/licences', label: 'Licences', icon: Receipt }, { path: '/threats', label: 'Threat signals', icon: ShieldAlert }, { path: '/compliance', label: 'Compliance', icon: ClipboardCheck },
  ] },
  { group: 'Tools', items: [
    { path: '/assistant', label: 'Lantern AI', icon: Bot }, { path: '/scripts', label: 'PowerShell studio', icon: TerminalSquare }, { path: '/reports', label: 'Reports', icon: FileText }, { path: '/automation', label: 'Automation', icon: Timer }, { path: '/history', label: 'Assessment history', icon: History },
  ] },
  { group: 'Administration', items: [{ path: '/audit', label: 'Audit log', icon: ScrollText }, { path: '/settings', label: 'Tenant settings', icon: Settings }] },
];
export const GLOBAL_NAV = [{ href: '/tasks', label: 'My tasks', icon: ListTodo }, { href: '/tenants', label: 'All tenants', icon: Building2 }, { href: '/controls', label: 'Control library', icon: LibraryBig }, { href: '/settings', label: 'Workspace settings', icon: Settings }] as const;
