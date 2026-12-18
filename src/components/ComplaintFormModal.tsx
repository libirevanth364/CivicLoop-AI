import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  FileText,
  Sparkles,
  MapPin,
  Camera,
  AlertCircle,
  CheckCircle2,
  Send,
  Loader2,
  Navigation,
  Info
} from 'lucide-react';
import { ComplaintCategory, ComplaintSeverity } from '../types';
import { Language, translations } from '../i18n';
import { CHENNAI_ZONES } from '../data/mockData';
import { authenticatedFetch, saveComplaintToFirestore } from '../firebase';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmitSuccess: () => void;
  currentLang: Language;
}

export const ComplaintFormModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSubmitSuccess,
  currentLang,
}) => {
  const t = translations[currentLang];

  const [category, setCategory] = useState<ComplaintCategory>('Waterlogging & Stormwater');
  const [description, setDescription] = useState('');
  const [englishTranslation, setEnglishTranslation] = useState('');
  const [title, setTitle] = useState('');
  const [area, setArea] = useState('');
  const [zone, setZone] = useState('');
  const [ward, setWard] = useState<number | ''>('');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState<number | ''>('');
  const [longitude, setLongitude] = useState<number | ''>('');
  const [severity, setSeverity] = useState<ComplaintSeverity | ''>('');
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [isTranslating, setIsTranslating] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submissionResult, setSubmissionResult] = useState<{
    success: boolean;
    complaintId?: string;
    isRecurrent?: boolean;
    clusterId?: string;
    isPostRepairRelapse?: boolean;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>('button, input, select, textarea')?.focus();
    const handleDialogKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]')];
      if (!controls.length) return;
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) { event.preventDefault(); controls[0].focus(); }
    };
    document.addEventListener('keydown', handleDialogKeys);
    return () => { document.removeEventListener('keydown', handleDialogKeys); previousFocus?.focus(); };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTranslateTanglish = async () => {
    if (!description.trim()) return;
    setIsTranslating(true);
    setFormError('');
    try {
      const res = await authenticatedFetch('/api/translate-tanglish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: description }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Translation service is unavailable.');
      }
      if (data.englishTranslation) {
        setEnglishTranslation(data.englishTranslation);
      }
      if (data.summaryTitle && !title) {
        setTitle(data.summaryTitle);
      }
      if (data.category) {
        setCategory(data.category as ComplaintCategory);
      }
      if (data.severity) {
        setSeverity(data.severity as ComplaintSeverity);
      }
    } catch (err) {
      console.error('Translation error:', err);
      setFormError(err instanceof Error ? err.message : 'Translation service is unavailable.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) { setFormError('Location is not available in this browser. Enter the coordinates manually.'); return; }
    setIsLocating(true); setFormError('');
    navigator.geolocation.getCurrentPosition((position) => {
      setLatitude(Number(position.coords.latitude.toFixed(6)));
      setLongitude(Number(position.coords.longitude.toFixed(6)));
      setIsLocating(false);
    }, () => {
      setFormError('We could not access your location. Check browser permission or enter the coordinates manually.');
      setIsLocating(false);
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description || !area) return;

    setIsSubmitting(true);
    setFormError('');
    try {
      const res = await authenticatedFetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          title: title || `${area} - ${category}`,
          description,
          englishTranslation: englishTranslation || undefined,
          area,
          zone,
          ward,
          landmark,
          latitude,
          longitude,
          severity,
          citizenName,
          citizenPhone,
          photoUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Complaint could not be submitted.');
      }
      if (data.complaint) {
        saveComplaintToFirestore(data.complaint);
      }
      setSubmissionResult({
        success: true,
        complaintId: data.complaint?.id,
        isRecurrent: data.isRecurrent,
        clusterId: data.cluster?.id,
        isPostRepairRelapse: data.isPostRepairRelapse,
      });
    } catch (err) {
      console.error('Submit complaint error:', err);
      setFormError(err instanceof Error ? err.message : 'Complaint could not be submitted.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="civic-dialog-backdrop">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="complaint-dialog-title" className="civic-dialog-panel">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-gray-200 bg-gray-50/70 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded border border-indigo-200 uppercase">Civic service request</span>
            </div>
            <h2 id="complaint-dialog-title" className="text-base sm:text-lg font-bold text-gray-900 tracking-tight mt-1">
              {currentLang === 'en' ? 'Report a civic issue' : 'பொதுப் பிரச்சினையைப் புகாரளிக்கவும்'}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Share what happened and where. Your report will be linked to your account so you can follow its progress.
            </p>
          </div>

          <button
            onClick={onClose}
            type="button"
            aria-label="Close report form"
            className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 p-5 overflow-y-auto space-y-4 text-xs">
          {/* Submission Result Feedback */}
          {submissionResult && (
            <div
              className={`p-4 rounded-xl border text-xs space-y-1.5 ${
                submissionResult.isPostRepairRelapse
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : submissionResult.isRecurrent
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Report received</span>
              </div>
              {submissionResult.complaintId && <p>Reference: <strong>{submissionResult.complaintId}</strong></p>}
              {submissionResult.isPostRepairRelapse && (
                <p className="font-semibold text-rose-700">
                  ⚠️ ALARM: Correlated to completed repair at cluster {submissionResult.clusterId}. Escalated as Contractor Warranty Relapse!
                </p>
              )}
              {submissionResult.isRecurrent && !submissionResult.isPostRepairRelapse && (
                <p className="font-medium text-amber-800">
                  Correlated with existing cluster {submissionResult.clusterId}. Recurrence priority score re-computed.
                </p>
              )}
            </div>
          )}

          {formError && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Form */}
          {!submissionResult && <form onSubmit={handleSubmit} className="space-y-4">
            {/* Description & Tanglish AI Translation */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="complaint-description" className="text-gray-700 font-semibold">
                  {currentLang === 'ta' ? 'புகார் விவரம் (தமிழ், ஆங்கிலம் அல்லது Tanglish)' : 'What happened? (English, Tamil, or Tanglish)'}
                </label>
                <button
                  type="button"
                  onClick={handleTranslateTanglish}
                  disabled={isTranslating || !description.trim()}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isTranslating ? t.analyzingWithGemini : t.translateWithAi}</span>
                </button>
              </div>
              <textarea
                id="complaint-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.tanglishHelper}
                className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2.5 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                required
              />
              {englishTranslation && (
                <div className="mt-1.5 p-2 bg-indigo-50 rounded border border-indigo-100 text-[11px] text-indigo-900">
                <strong>{currentLang === 'ta' ? 'ஆங்கில மொழிபெயர்ப்பு:' : 'English translation:'}</strong> {englishTranslation}
                </div>
              )}
            </div>

            {/* Grid fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="complaint-category" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'உள்கட்டமைப்பு வகை' : 'Infrastructure category'}</label>
                <select
                  id="complaint-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                >
                  <option value="Waterlogging & Stormwater">Waterlogging & Stormwater</option>
                  <option value="Potholes & Road Damage">Potholes & Road Damage</option>
                  <option value="Sewage Overflow">Sewage Overflow</option>
                  <option value="Solid Waste / Canal Choking">Solid Waste / Canal Choking</option>
                  <option value="Streetlight Outage">Streetlight Outage</option>
                  <option value="Fallen Tree / Hazard">Fallen Tree / Hazard</option>
                </select>
              </div>

              <div>
                <label htmlFor="complaint-severity" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'தீவிரம்' : 'Severity'}</label>
                <select
                  id="complaint-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as ComplaintSeverity)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                >
                  <option value="" disabled>Select severity</option>
                  <option value="critical">Critical (Immediate Hazard)</option>
                  <option value="high">High (Major Inundation)</option>
                  <option value="medium">Medium (Partial Inconvenience)</option>
                  <option value="low">Low (Minor Puddle)</option>
                </select>
              </div>

              <div>
                <label htmlFor="complaint-area" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'பகுதி அல்லது தெரு' : 'Area or street'}</label>
                <input
                  id="complaint-area"
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label htmlFor="complaint-zone" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'சென்னை மண்டலம்' : 'Chennai zone'}</label>
                <select
                  id="complaint-zone"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  required
                >
                  <option value="" disabled>Select a zone</option>
                  {CHENNAI_ZONES.map((z) => (
                    <option key={z.id} value={z.name}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="complaint-ward" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'வார்டு எண்' : 'Ward number'}</label>
                <input
                  id="complaint-ward"
                  type="number"
                  value={ward}
                  onChange={(e) => setWard(e.target.value === '' ? '' : Number(e.target.value))}
                  min={1}
                  max={200}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div className="civic-coordinate-heading">
                <p className="civic-form-label">{currentLang === 'ta' ? 'இடக் குறியீடுகள்' : 'Location coordinates'}</p>
                <button type="button" className="civic-button civic-button-secondary civic-location-button" onClick={handleUseLocation} disabled={isLocating}><Navigation size={15} />{isLocating ? (currentLang === 'ta' ? 'இடம் கண்டறியப்படுகிறது…' : 'Finding location…') : (currentLang === 'ta' ? 'என் இருப்பிடத்தைப் பயன்படுத்து' : 'Use my location')}</button>
                <p className="civic-form-help">{currentLang === 'ta' ? 'வரைபடத்தில் புகாரைக் காட்ட மட்டுமே இருப்பிடம் பயன்படும். குறியீடுகளை நீங்களே உள்ளிடலாம்.' : 'Location is used only to place the report on the service map. You may enter coordinates yourself.'}</p>
              </div>
              <div>
                <label htmlFor="complaint-latitude" className="block text-gray-700 font-semibold mb-1">Latitude</label>
                <input
                  id="complaint-latitude"
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label htmlFor="complaint-longitude" className="block text-gray-700 font-semibold mb-1">Longitude</label>
                <input
                  id="complaint-longitude"
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  required
                />
              </div>

              <div>
                <label htmlFor="complaint-landmark" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'அருகிலுள்ள அடையாளம் (விருப்பம்)' : 'Nearby landmark (optional)'}</label>
                <input
                  id="complaint-landmark"
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="complaint-name" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'உங்கள் பெயர் (விருப்பம்)' : 'Your name (optional)'}</label>
                <input
                  id="complaint-name"
                  type="text"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="complaint-phone" className="block text-gray-700 font-semibold mb-1">{currentLang === 'ta' ? 'தொடர்பு எண் (விருப்பம்)' : 'Contact number (optional)'}</label>
                <input
                  id="complaint-phone"
                  type="text"
                  value={citizenPhone}
                  onChange={(e) => setCitizenPhone(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                />
              </div>
            </div>

            {/* Photo URL */}
            <div>
              <label htmlFor="complaint-photo" className="block text-gray-700 font-semibold mb-1">
                {currentLang === 'ta' ? 'புகைப்பட இணைப்பு (விருப்பம்)' : 'Photo evidence URL (optional)'}
              </label>
              <input
                id="complaint-photo"
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2 text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
              />
            </div>

            {/* Submit */}
            <div className="flex justify-end gap-2.5 pt-3 border-t border-gray-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition cursor-pointer font-medium text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold text-xs shadow-xs transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Submit & Run Recurrence Check</span>
              </button>
            </div>
          </form>}
          {submissionResult && <div className="pt-3"><button type="button" className="civic-button civic-button-primary" onClick={() => { onSubmitSuccess(); onClose(); }}>View my reports <span aria-hidden="true">→</span></button></div>}
        </div>
      </div>
    </div>
  );
};
