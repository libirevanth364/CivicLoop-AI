import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Check, CircleHelp, Database, Globe2, LogOut, RefreshCw, ShieldCheck, UserRound, X } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { Language } from '../i18n';
import type { AppRole } from './Sidebar';

interface Props { currentLang: Language; currentUser: FirebaseUser; role: AppRole; onSignOut: () => void; }
interface Health { status: string; storageMode: string; persistence: string; databaseConnected: boolean; firebaseProjectIdConfigured: boolean; geminiConfigured: boolean; }
const roleLabels: Record<AppRole, string> = { citizen: 'Resident', officer: 'Civic officer', engineer: 'Field engineer', admin: 'Administrator' };

export const SettingsView: React.FC<Props> = ({ currentLang, currentUser, role, onSignOut }) => {
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState('');
  const [checking, setChecking] = useState(false);
  const refresh = useCallback(async () => {
    setChecking(true); setHealthError('');
    try {
      const response = await fetch('/api/health');
      const result = await response.json() as Health;
      if (!response.ok && result.status !== 'degraded') throw new Error('Service status is temporarily unavailable.');
      setHealth(result);
    } catch (error) { setHealthError(error instanceof Error ? error.message : 'Service status is temporarily unavailable.'); }
    finally { setChecking(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const serviceLabel = (value: boolean | undefined) => value === undefined ? 'Checking' : value ? 'Available' : 'Unavailable';

  return <div className="civic-settings-page">
    <header className="civic-page-heading"><div><p className="civic-eyebrow">ACCOUNT & SERVICE INFORMATION</p><h2>Account settings</h2><p>Review your signed-in account, language and current service availability.</p></div></header>
    <section className="civic-settings-section"><div className="civic-section-heading"><UserRound size={18} /><div><h3>Signed-in account</h3><p>Your identity and CivicLoop access level.</p></div></div><div className="civic-profile-line">{currentUser.photoURL ? <img src={currentUser.photoURL} alt="" className="civic-profile-avatar" /> : <span className="civic-profile-avatar civic-avatar-initial">{(currentUser.displayName || 'C').slice(0, 1).toUpperCase()}</span>}<div className="civic-profile-copy"><strong>{currentUser.displayName || 'CivicLoop user'}</strong><span>{currentUser.email || 'Email unavailable'}</span></div><span className="civic-role-tag"><ShieldCheck size={14} />{roleLabels[role]}</span></div><button type="button" onClick={onSignOut} className="civic-button civic-button-secondary"><LogOut size={16} /> Sign out</button></section>
    <section className="civic-settings-section"><div className="civic-section-heading"><Globe2 size={18} /><div><h3>Language</h3><p>Choose the interface language from the control in the top bar.</p></div></div><div className="civic-language-note"><span className="civic-setting-value">{currentLang === 'ta' ? 'தமிழ்' : 'English'}</span><span>Language preference applies to this session.</span></div></section>
    <section className="civic-settings-section"><div className="civic-section-heading"><Database size={18} /><div><h3>Service availability</h3><p>Live status from the CivicLoop service endpoint. Configuration values and credentials are not exposed here.</p></div><button type="button" className="civic-button civic-button-secondary civic-check-button" onClick={() => void refresh()} disabled={checking}><RefreshCw size={15} className={checking ? 'civic-spin' : ''} /> Check again</button></div>
      {healthError && <div className="civic-state-message is-error" role="alert"><span>{healthError}</span><button type="button" className="civic-button civic-button-secondary" onClick={() => void refresh()}>Retry</button></div>}
      <dl className="civic-service-grid"><div><dt><Activity size={15} />Civic service API</dt><dd className={health?.status === 'ok' ? 'is-good' : health ? 'is-warning' : ''}>{health?.status === 'ok' ? <Check size={14} /> : health ? <X size={14} /> : null}{health ? (health.status === 'ok' ? 'Available' : 'Degraded') : checking ? 'Checking' : 'Not checked'}</dd></div><div><dt><Database size={15} />Application storage</dt><dd>{health ? (health.storageMode === 'postgres' ? 'PostgreSQL' : 'Local JSON') : 'Not checked'}</dd></div><div><dt><ShieldCheck size={15} />Sign-in verification</dt><dd className={health?.firebaseProjectIdConfigured ? 'is-good' : health ? 'is-warning' : ''}>{serviceLabel(health?.firebaseProjectIdConfigured)}</dd></div><div><dt><CircleHelp size={15} />Civic assistant</dt><dd className={health?.geminiConfigured ? 'is-good' : health ? 'is-warning' : ''}>{serviceLabel(health?.geminiConfigured)}</dd></div></dl>
      <p className="civic-settings-footnote">Status may not reflect every external provider request. Reported service availability does not guarantee that a specific action will succeed.</p>
    </section>
  </div>;
};
