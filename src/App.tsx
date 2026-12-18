import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, FilePlus2, ShieldCheck } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import type { Complaint, RecurrenceCluster, SystemStats } from './types';
import { translations, type Language } from './i18n';
import { Sidebar, type AppRole, type NavTab } from './components/Sidebar';
import { Header } from './components/Header';
import { OverviewView } from './components/OverviewView';
import { ComplaintsManagementView } from './components/ComplaintsManagementView';
import { RecurrenceIntelligenceView } from './components/RecurrenceIntelligenceView';
import { HotspotMapView } from './components/HotspotMapView';
import { InspectionsVerificationView } from './components/InspectionsVerificationView';
import { AnalyticsReportsView } from './components/AnalyticsReportsView';
import { CivicChatbotView } from './components/CivicChatbotView';
import { SettingsView } from './components/SettingsView';
import { CitizenServiceView } from './components/CitizenServiceView';
import { CivicLoopMark } from './components/CivicLoopMark';
import { ClusterDetailModal } from './components/ClusterDetailModal';
import { ComplaintFormModal } from './components/ComplaintFormModal';
import { exportDashboardStatsPDF } from './utils/pdfExport';
import { auth, signInWithGoogle, logoutUser, authenticatedFetch } from './firebase';

const allowedTabs: Record<AppRole, NavTab[]> = {
  citizen: ['overview', 'complaints', 'chatbot', 'settings'],
  officer: ['overview', 'complaints', 'recurrence', 'map', 'analytics', 'chatbot', 'settings'],
  engineer: ['overview', 'complaints', 'recurrence', 'map', 'inspections', 'chatbot', 'settings'],
  admin: ['overview', 'complaints', 'recurrence', 'map', 'inspections', 'analytics', 'chatbot', 'settings'],
};

const roleName: Record<AppRole, string> = { citizen: 'Resident', officer: 'Civic officer', engineer: 'Field engineer', admin: 'Administrator' };

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [currentLang, setCurrentLang] = useState<Language>('en');
  const [clusters, setClusters] = useState<RecurrenceCluster[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<RecurrenceCluster | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<AppRole>('citizen');
  const [roleReady, setRoleReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const fetchData = useCallback(async (forRole: AppRole) => {
    const requestUser = auth.currentUser;
    if (!requestUser) return;
    setIsLoading(true);
    setDataError(null);
    try {
      if (forRole === 'citizen') {
        const response = await authenticatedFetch('/api/complaints');
        if (!response.ok) throw new Error(response.status === 403 ? 'Your account is not permitted to view these reports.' : `Service returned ${response.status}.`);
        const nextComplaints = await response.json() as Complaint[];
        if (auth.currentUser?.uid === requestUser.uid) { setComplaints(nextComplaints); setClusters([]); setStats(null); }
      } else {
        const [statsResponse, clusterResponse, complaintResponse] = await Promise.all([
          authenticatedFetch('/api/stats'), authenticatedFetch('/api/clusters'), authenticatedFetch('/api/complaints'),
        ]);
        const denied = [statsResponse, clusterResponse, complaintResponse].find((response) => !response.ok);
        if (denied) throw new Error(denied.status === 403 ? 'Your account does not have access to the operations workspace.' : `Civic services returned ${denied.status}.`);
        const [nextStats, nextClusters, nextComplaints] = await Promise.all([statsResponse.json(), clusterResponse.json(), complaintResponse.json()]) as [SystemStats, RecurrenceCluster[], Complaint[]];
        if (auth.currentUser?.uid === requestUser.uid) { setStats(nextStats); setClusters(nextClusters); setComplaints(nextComplaints); }
      }
    } catch (error) {
      if (auth.currentUser?.uid === requestUser.uid) setDataError(error instanceof Error ? error.message : 'Civic service data is temporarily unavailable.');
    } finally {
      if (auth.currentUser?.uid === requestUser.uid) setIsLoading(false);
    }
  }, []);

  useEffect(() => onAuthStateChanged(auth, (user) => { setCurrentUser(user); setAuthReady(true); setAuthError(null); }), []);

  useEffect(() => {
    let active = true;
    if (!currentUser) {
      setRole('citizen'); setRoleReady(true); setClusters([]); setComplaints([]); setStats(null);
      setSelectedCluster(null); setDataError(null); setIsLoading(false); setActiveTab('overview');
      return () => { active = false; };
    }
    setRoleReady(false);
    currentUser.getIdTokenResult().then((token) => {
      const claim = token.claims.role;
      const nextRole: AppRole = claim === 'officer' || claim === 'engineer' || claim === 'admin' ? claim : 'citizen';
      if (!active) return;
      setRole(nextRole); setRoleReady(true);
      setActiveTab((tab) => allowedTabs[nextRole].includes(tab) ? tab : 'overview');
      void fetchData(nextRole);
    }).catch(() => {
      if (!active) return;
      setRoleReady(true); setDataError('We could not verify your account permissions. Refresh your sign-in and try again.');
    });
    return () => { active = false; };
  }, [currentUser, fetchData]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileSidebarOpen(false); };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try { await signInWithGoogle(); }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Sign-in could not be completed. Please try again.'); }
  };
  const handleSignOut = async () => { setSelectedCluster(null); setComplaints([]); setClusters([]); setStats(null); await logoutUser(); };
  const handleClusterUpdated = (updated: RecurrenceCluster) => { setClusters((previous) => previous.map((cluster) => cluster.id === updated.id ? updated : cluster)); setSelectedCluster(updated); void fetchData(role); };
  const handleNavigate = (tab: NavTab) => { if (allowedTabs[role].includes(tab)) setActiveTab(tab); };
  const title = useMemo(() => {
    if (currentLang === 'ta') {
      if (role === 'citizen' && activeTab === 'overview') return 'என் சேவை';
      if (role === 'citizen' && activeTab === 'complaints') return 'என் புகார்கள்';
      return translations.ta[({ overview: 'overview', complaints: 'complaints', recurrence: 'recurrence', map: 'hotspotMap', inspections: 'inspections', analytics: 'analytics', chatbot: 'chatbot', settings: 'settings' } as Record<NavTab, keyof typeof translations.ta>)[activeTab]];
    }
    if (role === 'citizen') return ({ overview: 'My service', complaints: 'My reports', chatbot: 'Civic assistant', settings: 'Account' } as Partial<Record<NavTab, string>>)[activeTab] || 'CivicLoop';
    return ({ overview: 'Operations overview', complaints: 'Complaints', recurrence: 'Recurring issues', map: 'Service map', inspections: 'Inspections', analytics: 'Service reports', chatbot: 'Civic assistant', settings: 'Account' } as Record<NavTab, string>)[activeTab];
  }, [activeTab, currentLang, role]);

  if (!authReady) return <main className="civic-auth-loading" aria-live="polite"><span className="civic-brand-mark"><CivicLoopMark /></span><p>{currentLang === 'ta' ? 'CivicLoop உடன் இணைகிறது…' : 'Connecting to CivicLoop…'}</p></main>;

  if (!currentUser) return <main className="civic-public-page">
    <header className="civic-public-header"><a className="civic-brand" href="#welcome"><span className="civic-brand-mark"><CivicLoopMark size={23} /></span><span className="civic-brand-copy"><strong>CivicLoop</strong><small>{currentLang === 'ta' ? 'சென்னை குடிமைச் சேவைகள்' : 'Chennai civic services'}</small></span></a><div className="civic-language-switch" role="group" aria-label={currentLang === 'ta' ? 'மொழியைத் தேர்ந்தெடுக்கவும்' : 'Choose language'}><button type="button" aria-pressed={currentLang === 'en'} onClick={() => setCurrentLang('en')}>EN</button><button type="button" aria-pressed={currentLang === 'ta'} onClick={() => setCurrentLang('ta')}>தமிழ்</button></div></header>
    <section className="civic-public-content" id="welcome"><p className="civic-eyebrow">{currentLang === 'ta' ? 'சென்னை · பொதுச் சேவை' : 'GREATER CHENNAI · PUBLIC SERVICE'}</p><h1>{currentLang === 'ta' ? 'உள்ளூர் சிக்கல்களுக்கு தீர்வை நோக்கிய தெளிவான வழி.' : 'Local issues deserve a clear path to resolution.'}</h1><p className="civic-public-lede">{currentLang === 'ta' ? 'சேவைச் சிக்கலைப் புகாரளித்து, குறிப்பு எண்ணைப் பெற்று, பொறுப்பான குழுக்களின் நிலைமாற்றங்களைத் தெரிந்துகொள்ளுங்கள்.' : 'Report a neighbourhood service issue, keep its reference, and follow verified updates from the teams responsible.'}</p><button className="civic-button civic-button-primary civic-public-cta" type="button" onClick={handleSignIn}><ShieldCheck size={18} /> {currentLang === 'ta' ? 'பாதுகாப்பாகத் தொடரவும்' : 'Continue securely'} <ArrowRight size={17} /></button><p className="civic-privacy-line">{currentLang === 'ta' ? 'புகார் அளிக்கவும், உங்கள் கணக்குடன் இணைக்கப்பட்ட கோரிக்கைகளைப் பார்க்கவும் Google மூலம் உள்நுழையவும்.' : 'Sign in with Google to submit a report and see requests linked to your account.'}</p>{authError && <div className="civic-state-message is-error" role="alert">{authError}</div>}<div className="civic-public-rule"><span><FilePlus2 size={18} /></span><div><strong>{currentLang === 'ta' ? 'குடிமைப் பிரச்சினையைப் புகாரளிக்கவும்' : 'Report a civic issue'}</strong><p>{currentLang === 'ta' ? 'என்ன நடந்தது, எங்கு நடந்தது என்பதை விவரிக்கவும். புகார் சேவைப் பணியகத்திற்கு அனுப்பப்படும்.' : 'Describe what is happening and where. Your report is sent to the civic service desk.'}</p></div><span className="civic-rule-number">01</span></div><div className="civic-public-rule"><span><Activity size={18} /></span><div><strong>{currentLang === 'ta' ? 'முன்னேற்றத்தைப் பின்தொடரவும்' : 'Follow its progress'}</strong><p>{currentLang === 'ta' ? 'குறிப்பு எண் மற்றும் சமீபத்திய நிலையைக் காண உங்கள் கணக்கைப் பயன்படுத்தவும்.' : 'Use your account to check the latest recorded status and reference number.'}</p></div><span className="civic-rule-number">02</span></div></section>
    <footer className="civic-public-footer">CivicLoop · {currentLang === 'ta' ? 'சென்னை குடிமைச் சேவைகள்' : 'Chennai civic services'} <span>{currentLang === 'ta' ? 'பாதுகாப்பான அணுகல் · தமிழ் மற்றும் ஆங்கிலம்' : 'Secure access · English and Tamil'}</span></footer>
  </main>;

  return <div className="civic-app-shell">
    <a href="#main-content" className="civic-skip-link">Skip to main content</a>
    <Sidebar activeTab={activeTab} onSelectTab={handleNavigate} currentLang={currentLang} postRepairRelapseCount={clusters.filter((cluster) => cluster.isPostRepairRecurrence || cluster.status === 'post_repair_relapse').length} currentUser={currentUser} role={role} onSignIn={handleSignIn} onSignOut={handleSignOut} mobileOpen={mobileSidebarOpen} onCloseMobile={() => setMobileSidebarOpen(false)} />
    <div className="civic-workspace">
      <Header currentLang={currentLang} onLanguageChange={setCurrentLang} activeTabTitle={title} onOpenReportModal={() => setIsReportModalOpen(true)} onExportBriefing={() => exportDashboardStatsPDF(stats, clusters)} currentUser={currentUser} role={role} clusters={clusters} onSelectCluster={setSelectedCluster} onOpenMobile={() => setMobileSidebarOpen(true)} />
      <main id="main-content" tabIndex={-1} className="civic-main-content">
        {!roleReady && <div className="civic-loading-state" role="status"><span className="civic-spinner" />Verifying your service access…</div>}
        {roleReady && dataError && <section className="civic-state-message is-error" role="alert"><div><strong>Service data is unavailable.</strong><p>{dataError}</p></div><button type="button" className="civic-button civic-button-secondary" onClick={() => void fetchData(role)}>Try again</button></section>}
        {roleReady && !dataError && role === 'citizen' && <CitizenServiceView view={activeTab === 'complaints' ? 'reports' : 'home'} currentLang={currentLang} complaints={complaints} loading={isLoading} error={null} onRetry={() => void fetchData(role)} onReport={() => setIsReportModalOpen(true)} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'overview' && <OverviewView stats={stats} clusters={clusters} complaints={complaints} onSelectCluster={setSelectedCluster} onNavigateToTab={handleNavigate} currentLang={currentLang} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'complaints' && <ComplaintsManagementView complaints={complaints} clusters={clusters} onSelectCluster={setSelectedCluster} onOpenReportModal={() => setIsReportModalOpen(true)} currentLang={currentLang} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'recurrence' && <RecurrenceIntelligenceView clusters={clusters} onSelectCluster={setSelectedCluster} currentLang={currentLang} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'map' && <HotspotMapView clusters={clusters} complaints={complaints} onSelectCluster={setSelectedCluster} currentLang={currentLang} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'inspections' && allowedTabs[role].includes('inspections') && <InspectionsVerificationView clusters={clusters} onRefreshClusters={() => fetchData(role)} onSelectCluster={setSelectedCluster} currentLang={currentLang} />}
        {roleReady && !dataError && role !== 'citizen' && activeTab === 'analytics' && allowedTabs[role].includes('analytics') && <AnalyticsReportsView stats={stats} clusters={clusters} onSelectCluster={setSelectedCluster} />}
        {roleReady && !dataError && activeTab === 'chatbot' && <CivicChatbotView currentLang={currentLang} role={role} />}
        {roleReady && !dataError && activeTab === 'settings' && <SettingsView currentLang={currentLang} currentUser={currentUser} role={role} onSignOut={handleSignOut} />}
        {roleReady && !dataError && !allowedTabs[role].includes(activeTab) && <div className="civic-state-message is-error" role="alert"><div><strong>This workspace is not available to this account.</strong><p>Your access is based on the role verified by CivicLoop.</p></div><button type="button" className="civic-button civic-button-secondary" onClick={() => handleNavigate('overview')}>Return to my workspace</button></div>}
      </main>
    </div>
    {selectedCluster && role !== 'citizen' && <ClusterDetailModal cluster={selectedCluster} onClose={() => setSelectedCluster(null)} onClusterUpdated={handleClusterUpdated} currentLang={currentLang} />}
    {isReportModalOpen && role === 'citizen' && <ComplaintFormModal isOpen onClose={() => setIsReportModalOpen(false)} onSubmitSuccess={() => { void fetchData(role); setActiveTab('complaints'); }} currentLang={currentLang} />}
    <span className="sr-only" aria-live="polite">Signed in as {roleName[role]}</span>
  </div>;
}
