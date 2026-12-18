import React from 'react';
import { Activity, BarChart3, Bot, ClipboardList, FileText, Layers, LogOut, MapPin, Menu, Settings, ShieldCheck, Wrench, X } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { translations, type Language } from '../i18n';
import { CivicLoopMark } from './CivicLoopMark';

export type AppRole = 'citizen' | 'officer' | 'engineer' | 'admin';
export type NavTab = 'overview' | 'complaints' | 'recurrence' | 'map' | 'inspections' | 'analytics' | 'chatbot' | 'settings';

interface Props {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  currentLang: Language;
  postRepairRelapseCount: number;
  currentUser: FirebaseUser | null;
  role: AppRole;
  onSignIn: () => void;
  onSignOut: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const staffItems = [
  { id: 'overview', label: 'Operations', icon: Activity, roles: ['officer', 'engineer', 'admin'] },
  { id: 'complaints', label: 'Complaints', icon: FileText, roles: ['officer', 'engineer', 'admin'] },
  { id: 'recurrence', label: 'Recurring issues', icon: Layers, roles: ['officer', 'engineer', 'admin'] },
  { id: 'map', label: 'Service map', icon: MapPin, roles: ['officer', 'engineer', 'admin'] },
  { id: 'inspections', label: 'Inspections', icon: ClipboardList, roles: ['engineer', 'admin'] },
  { id: 'analytics', label: 'Reports', icon: BarChart3, roles: ['officer', 'admin'] },
  { id: 'chatbot', label: 'Civic assistant', icon: Bot, roles: ['citizen', 'officer', 'engineer', 'admin'] },
  { id: 'settings', label: 'Account', icon: Settings, roles: ['citizen', 'officer', 'engineer', 'admin'] },
] as const;

const citizenItems = [
  { id: 'overview', label: 'My service', icon: Activity },
  { id: 'complaints', label: 'My reports', icon: FileText },
  { id: 'chatbot', label: 'Civic assistant', icon: Bot },
  { id: 'settings', label: 'Account', icon: Settings },
] as const;

export const Sidebar: React.FC<Props> = ({ activeTab, onSelectTab, currentLang, postRepairRelapseCount, currentUser, role, onSignIn, onSignOut, mobileOpen = false, onCloseMobile }) => {
  const items = role === 'citizen' ? citizenItems : staffItems.filter((item) => item.roles.some((itemRole) => itemRole === role));
  const t = translations[currentLang];
  const roleLabel = currentLang === 'ta'
    ? ({ citizen: 'குடியிருப்பாளர்', officer: 'அலுவலர்', engineer: 'களப் பொறியாளர்', admin: 'நிர்வாகி' } as const)[role]
    : role === 'citizen' ? 'Resident' : role === 'admin' ? 'Administrator' : role === 'engineer' ? 'Field engineer' : 'Civic officer';
  const navLabel = (id: NavTab, fallback: string) => currentLang === 'ta'
    ? ({ overview: role === 'citizen' ? 'என் சேவை' : t.overview, complaints: role === 'citizen' ? 'என் புகார்கள்' : t.complaints, recurrence: t.recurrence, map: t.hotspotMap, inspections: t.inspections, analytics: t.analytics, chatbot: t.chatbot, settings: t.settings } as Record<NavTab, string>)[id]
    : role === 'citizen' && id === 'overview' ? 'My service' : role === 'citizen' && id === 'complaints' ? 'My reports' : fallback;

  return (
    <>
      {mobileOpen && <button aria-label="Close navigation" onClick={onCloseMobile} className="civic-sidebar-backdrop md:hidden" />}
      <aside id="primary-navigation" className={`civic-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Primary navigation">
        <div className="civic-sidebar-top">
          <div className="civic-brand-row">
            <a href="#main-content" className="civic-brand" aria-label="CivicLoop home">
              <span className="civic-brand-mark"><CivicLoopMark size={23} /></span>
              <span className="civic-brand-copy"><strong>CivicLoop</strong><small>Chennai civic services</small></span>
            </a>
            <button className="civic-icon-button civic-mobile-close md:hidden" aria-label="Close navigation" onClick={onCloseMobile}><X size={18} /></button>
          </div>
          <p className="civic-nav-caption">{role === 'citizen' ? (currentLang === 'ta' ? 'உங்கள் சேவைகள்' : 'YOUR SERVICES') : (currentLang === 'ta' ? 'பணியிடம்' : 'WORKSPACE')}</p>
          <nav className="civic-nav-list">
            {items.map((item) => {
              const Icon = item.icon;
              const selected = activeTab === item.id;
              const badge = item.id === 'recurrence' && postRepairRelapseCount > 0 ? postRepairRelapseCount : null;
              return <button key={item.id} type="button" onClick={() => { onSelectTab(item.id); onCloseMobile?.(); }} className={`civic-nav-link ${selected ? 'is-active' : ''}`} aria-current={selected ? 'page' : undefined}>
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>{navLabel(item.id, item.label)}</span>
                {badge !== null && <span className="civic-nav-badge" aria-label={`${badge} active recurrence alerts`}>{badge}</span>}
              </button>;
            })}
          </nav>
        </div>

        <div className="civic-sidebar-bottom">
          {role !== 'citizen' && <div className="civic-workspace-note"><span className="civic-status-dot" aria-hidden="true" />Greater Chennai Corporation</div>}
          <div className="civic-account">
            {currentUser?.photoURL ? <img src={currentUser.photoURL} alt="" className="civic-avatar" /> : <span className="civic-avatar civic-avatar-initial" aria-hidden="true">{(currentUser?.displayName || 'C').slice(0, 1).toUpperCase()}</span>}
            <span className="civic-account-copy"><strong>{currentUser?.displayName || 'CivicLoop user'}</strong><small>{roleLabel}</small></span>
            {currentUser ? <button type="button" className="civic-icon-button civic-signout" onClick={onSignOut} aria-label="Sign out"><LogOut size={17} /></button> : <button type="button" className="civic-signin-link" onClick={onSignIn}>Sign in <ShieldCheck size={15} /></button>}
          </div>
        </div>
      </aside>
    </>
  );
};
