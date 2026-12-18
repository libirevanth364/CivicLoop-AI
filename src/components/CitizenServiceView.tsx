import React from 'react';
import { ArrowRight, CheckCircle2, Clock3, FilePlus2, FileText, MapPin, ShieldCheck } from 'lucide-react';
import type { Complaint } from '../types';
import type { Language } from '../i18n';

interface Props {
  complaints: Complaint[];
  view: 'home' | 'reports';
  currentLang: Language;
  onReport: () => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const statusLabel = (status: Complaint['status'], language: Language) => {
  if (language === 'ta') return ({
    reported: 'பெறப்பட்டது', triaged: 'பரிசீலனையில் உள்ளது', assigned: 'குழுவிடம் ஒப்படைக்கப்பட்டது', investigating: 'ஆய்வு நடைபெறுகிறது', repair_scheduled: 'பணி திட்டமிடப்பட்டது', work_completed_pending_inspection: 'பணி முடிந்தது · ஆய்வு நிலுவையில்', verified_resolved: 'தீர்வு உறுதிப்படுத்தப்பட்டது',
  } as Record<Complaint['status'], string>)[status] || 'நிலை கிடைக்கவில்லை';
  return ({
  reported: 'Received',
  triaged: 'Under review',
  assigned: 'Assigned to a team',
  investigating: 'Investigation in progress',
  repair_scheduled: 'Work scheduled',
  work_completed_pending_inspection: 'Work completed · verification pending',
  verified_resolved: 'Resolved and verified',
  } as Record<Complaint['status'], string>)[status] || 'Status unavailable';
};

const StatusMark: React.FC<{ status: Complaint['status']; language: Language }> = ({ status, language }) => status === 'verified_resolved'
  ? <span className="civic-status-tag is-complete"><CheckCircle2 size={14} />{language === 'ta' ? 'தீர்வு உறுதி' : 'Resolved'}</span>
  : <span className="civic-status-tag"><Clock3 size={14} /> {statusLabel(status, language)}</span>;

function ReportRow({ complaint, language }: { complaint: Complaint; language: Language }) {
  return <article className="civic-report-row">
    <div className="civic-report-ref"><FileText size={17} /><span>{complaint.id}</span></div>
    <div className="civic-report-main"><h3>{complaint.title}</h3><p><MapPin size={13} />{complaint.area}, Ward {complaint.ward}</p></div>
    <StatusMark status={complaint.status} language={language} />
    <time dateTime={complaint.createdAt}>{new Date(complaint.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
  </article>;
}

export const CitizenServiceView: React.FC<Props> = ({ complaints, view, currentLang, onReport, loading, error, onRetry }) => {
  const ta = currentLang === 'ta';
  const sorted = [...complaints].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const openCount = complaints.filter((item) => item.status !== 'verified_resolved').length;
  const resolvedCount = complaints.length - openCount;

  return <div className="civic-citizen-page">
    {view === 'home' && <section className="civic-welcome-band">
      <div><p className="civic-eyebrow">{ta ? 'உங்கள் குடிமைச் சேவை' : 'YOUR CIVIC SERVICE DESK'}</p><h2>{ta ? 'சிக்கலைப் புகாரளித்து அதன் நிலையைத் தெரிந்துகொள்ளுங்கள்.' : 'Report an issue. Follow what happens next.'}</h2><p>{ta ? 'உள்ளூர் சேவைச் சிக்கலைப் பதிவு செய்து, சென்னைப் பணிக்குழுக்களின் நிலைமாற்றங்களை இங்கே காணலாம்.' : 'Send a local service request and return here for status updates from Chennai’s civic teams.'}</p></div>
      <button type="button" className="civic-button civic-button-primary civic-report-cta" onClick={onReport}><FilePlus2 size={18} /> {ta ? 'சிக்கலைப் புகாரளிக்கவும்' : 'Report a civic issue'} <ArrowRight size={16} /></button>
    </section>}

    <section className="civic-citizen-summary" aria-label="Your service requests">
      <div className="civic-summary-heading"><div><p className="civic-eyebrow">{ta ? 'சேவை கோரிக்கைகள்' : 'SERVICE REQUESTS'}</p><h2>{ta ? (view === 'home' ? 'உங்கள் புகார்கள்' : 'உங்கள் புகார் வரலாறு') : (view === 'home' ? 'Your reports' : 'All your reports')}</h2></div><span className="civic-private-note"><ShieldCheck size={15} /> {ta ? 'உங்கள் கணக்கிற்கு மட்டும்' : 'Private to your account'}</span></div>
      <div className="civic-summary-numbers"><div><strong>{loading ? '—' : complaints.length}</strong><span>{ta ? 'மொத்தப் புகார்கள்' : 'Total reports'}</span></div><div><strong>{loading ? '—' : openCount}</strong><span>{ta ? 'நடைபெறுகிறது' : 'In progress'}</span></div><div><strong>{loading ? '—' : resolvedCount}</strong><span>{ta ? 'தீர்க்கப்பட்டது' : 'Resolved'}</span></div></div>

      {error && <div className="civic-state-message is-error" role="alert"><div><strong>{ta ? 'உங்கள் புகார்களை ஏற்ற முடியவில்லை.' : 'Your reports could not be loaded.'}</strong><p>{error}</p></div><button type="button" className="civic-button civic-button-secondary" onClick={onRetry}>{ta ? 'மீண்டும் முயற்சிக்கவும்' : 'Try again'}</button></div>}
      {loading && <div className="civic-loading-state" role="status" aria-live="polite"><span className="civic-spinner" />{ta ? 'உங்கள் புகார்கள் ஏற்றப்படுகின்றன…' : 'Loading your reports…'}</div>}
      {!loading && !error && sorted.length === 0 && <div className="civic-empty-state"><span className="civic-empty-icon"><FileText size={22} /></span><h3>{ta ? 'புகார்கள் எதுவும் இல்லை' : 'No reports yet'}</h3><p>{ta ? 'நீங்கள் பதிவு செய்யும் உள்ளூர் சிக்கலின் குறிப்பு மற்றும் முன்னேற்றம் இங்கே தோன்றும்.' : 'When you report a local issue, its reference and progress will appear here.'}</p><button type="button" className="civic-button civic-button-primary" onClick={onReport}><FilePlus2 size={16} /> {ta ? 'முதல் புகாரைப் பதிவு செய்க' : 'Make your first report'}</button></div>}
      {!loading && !error && sorted.length > 0 && <div className="civic-report-list">{(view === 'home' ? sorted.slice(0, 5) : sorted).map((complaint) => <ReportRow key={complaint.id} complaint={complaint} language={currentLang} />)}</div>}
      {view === 'home' && sorted.length > 5 && <p className="civic-list-footnote">{ta ? 'சமீபத்திய 5 புகார்கள் காட்டப்படுகின்றன. முழு வரலாற்றுக்கு “என் புகார்கள்” என்பதைத் திறக்கவும்.' : 'Showing the 5 most recent reports. Open “My reports” to see the full history.'}</p>}
    </section>

    <aside className="civic-service-note"><ShieldCheck size={18} /><div><strong>{ta ? 'உங்கள் புகார்கள் தனிப்பட்டவை' : 'Your reports are private'}</strong><p>{ta ? 'உங்கள் கணக்கில் பதிவு செய்த புகார்களை உங்கள் உள்நுழைந்த கணக்கு மட்டுமே காண முடியும்.' : 'Only your signed-in account can view the complaint details submitted under it.'}</p></div></aside>
  </div>;
};
