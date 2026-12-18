import React, { useState } from 'react';
import { Bell, FileDown, FilePlus2, Menu, X } from 'lucide-react';
import type { Language } from '../i18n';
import type { User as FirebaseUser } from 'firebase/auth';
import type { RecurrenceCluster } from '../types';
import type { AppRole } from './Sidebar';

interface Props {
  currentLang: Language;
  onLanguageChange: (lang: Language) => void;
  activeTabTitle: string;
  onOpenReportModal: () => void;
  onExportBriefing: () => void;
  currentUser: FirebaseUser | null;
  role: AppRole;
  clusters: RecurrenceCluster[];
  onSelectCluster: (cluster: RecurrenceCluster) => void;
  onOpenMobile?: () => void;
}

export const Header: React.FC<Props> = ({ currentLang, onLanguageChange, activeTabTitle, onOpenReportModal, onExportBriefing, currentUser, role, clusters, onSelectCluster, onOpenMobile }) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const relapsedClusters = clusters.filter((cluster) => cluster.isPostRepairRecurrence || cluster.status === 'post_repair_relapse');
  const isStaff = role !== 'citizen';

  return <header className="civic-topbar">
    <div className="civic-topbar-title">
      <button type="button" onClick={onOpenMobile} className="civic-icon-button civic-menu-trigger md:hidden" aria-label="Open navigation" aria-controls="primary-navigation"><Menu size={20} /></button>
      <div><p className="civic-eyebrow">{isStaff ? 'CHENNAI · CIVIC OPERATIONS' : 'CHENNAI · RESIDENT SERVICES'}</p><h1>{activeTabTitle}</h1></div>
    </div>
    <div className="civic-topbar-actions">
      <div className="civic-language-switch" role="group" aria-label="Choose language">
        <button type="button" aria-pressed={currentLang === 'en'} onClick={() => onLanguageChange('en')}>EN</button>
        <button type="button" aria-pressed={currentLang === 'ta'} onClick={() => onLanguageChange('ta')}>தமிழ்</button>
      </div>
      {isStaff && <>
        <div className="civic-notification-wrap">
          <button type="button" className="civic-icon-button civic-notification-button" onClick={() => setShowNotifications((visible) => !visible)} aria-label={`Recurrence alerts${relapsedClusters.length ? `, ${relapsedClusters.length} active` : ''}`} aria-expanded={showNotifications} aria-controls="recurrence-alerts">
            <Bell size={18} />{relapsedClusters.length > 0 && <span className="civic-notification-count">{relapsedClusters.length}</span>}
          </button>
          {showNotifications && <section className="civic-alert-popover" id="recurrence-alerts" aria-label="Recurrence alerts">
            <div className="civic-alert-heading"><div><p className="civic-eyebrow">SERVICE MONITORING</p><h2>Recurrence alerts</h2></div><button className="civic-icon-button" type="button" onClick={() => setShowNotifications(false)} aria-label="Close alerts"><X size={17} /></button></div>
            {relapsedClusters.length === 0 ? <p className="civic-empty-inline">No active post-repair recurrences.</p> : <ul className="civic-alert-list">{relapsedClusters.map((cluster) => <li key={cluster.id}><button type="button" onClick={() => { onSelectCluster(cluster); setShowNotifications(false); }}><strong>{cluster.area}</strong><span>{cluster.zone} · Ward {cluster.ward}</span><small>Reported again after a completed repair · Priority {cluster.priorityScore}/100</small></button></li>)}</ul>}
          </section>}
        </div>
        <button type="button" onClick={onExportBriefing} className="civic-button civic-button-secondary civic-export-button"><FileDown size={16} /><span>Export report</span></button>
      </>}
      {role === 'citizen' && currentUser && <button type="button" onClick={onOpenReportModal} className="civic-button civic-button-primary"><FilePlus2 size={16} /><span>Report an issue</span></button>}
    </div>
  </header>;
};
