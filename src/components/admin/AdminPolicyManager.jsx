import { useContext, useEffect, useState } from 'react';
import { CheckCircle2, Eye, FileText, Save, UploadCloud } from 'lucide-react';
import toast from 'react-hot-toast';
import { AuthContext } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

const POLICIES = [
  { key: 'terms', dbField: 'terms_and_conditions', label: 'Terms and Conditions' },
  { key: 'privacy', dbField: 'privacy_policy', label: 'Privacy Policy' },
  { key: 'refund', dbField: 'refund_policy', label: 'Refund and Cancellation Policy' },
];

export default function AdminPolicyManager() {
  const auth = useContext(AuthContext);
  const adminKey = auth?.user?.id || 'anon';
  const [activeKey, setActiveKey] = useState('terms');
  const [published, setPublished] = useState({ terms: '', privacy: '', refund: '' });
  const [drafts, setDrafts] = useState({ terms: '', privacy: '', refund: '' });
  const [settingsId, setSettingsId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setError('');
      const { data, error: err } = await supabase
        .from('agency_settings')
        .select('id, terms_and_conditions, privacy_policy, refund_policy')
        .limit(1)
        .maybeSingle();
      if (!mounted) return;
      setLoading(false);
      if (err) {
        setError(err.message);
        return;
      }
      if (data) {
        setSettingsId(data.id);
        const pub = {
          terms: data.terms_and_conditions || '',
          privacy: data.privacy_policy || '',
          refund: data.refund_policy || '',
        };
        setPublished(pub);
        setDrafts({
          terms: localStorage.getItem(`admin_policy_draft_${adminKey}_terms`) ?? pub.terms,
          privacy: localStorage.getItem(`admin_policy_draft_${adminKey}_privacy`) ?? pub.privacy,
          refund: localStorage.getItem(`admin_policy_draft_${adminKey}_refund`) ?? pub.refund,
        });
      }
    }
    load();
    return () => { mounted = false; };
  }, [adminKey]);

  const currentPolicy = POLICIES.find((p) => p.key === activeKey);
  const currentDraft = drafts[activeKey] || '';
  const currentPublished = published[activeKey] || '';
  const hasUnsavedChanges = currentDraft !== currentPublished;

  function handleSaveDraft() {
    localStorage.setItem(`admin_policy_draft_${adminKey}_${activeKey}`, currentDraft);
    toast.success(`${currentPolicy.label} draft saved locally.`);
  }

  async function handlePublish() {
    if (!settingsId) {
      toast.error('Agency settings record not found.');
      return;
    }
    setSaving(true);
    setError('');
    const { data: updatedRow, error: uErr } = await supabase
      .from('agency_settings')
      .update({ [currentPolicy.dbField]: currentDraft })
      .eq('id', settingsId)
      .select(`id, ${currentPolicy.dbField}`)
      .maybeSingle();
    setSaving(false);
    setConfirming(false);
    if (uErr || !updatedRow) {
      const msg = uErr?.message || 'Update failed: no agency settings row was updated.';
      setError(msg);
      toast.error(msg);
      return;
    }
    setPublished((prev) => ({ ...prev, [activeKey]: currentDraft }));
    localStorage.removeItem(`admin_policy_draft_${adminKey}_${activeKey}`);
    toast.success(`${currentPolicy.label} published.`);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-[#F97316]" />
          <h2 className="text-lg font-extrabold text-[#0B1739]">Policy Management</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {POLICIES.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => { setActiveKey(p.key); setPreviewing(false); setConfirming(false); }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${activeKey === p.key ? 'bg-[#0B1739] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-6 text-xs text-slate-500">Loading policies...</div>
      ) : (
        <div className="mt-4 space-y-4">
          {error ? <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</div> : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Status: {currentPublished ? <strong className="text-emerald-700">Published</strong> : <strong className="text-amber-700">Not Published</strong>}
              {hasUnsavedChanges ? <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">Unsaved changes</span> : null}
            </span>
            <span>{currentDraft.length} characters</span>
          </div>

          {previewing ? (
            <div className="min-h-[180px] rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="whitespace-pre-line text-sm leading-6 text-slate-700">{currentDraft || 'No content to preview.'}</p>
            </div>
          ) : (
            <textarea
              aria-label={`${currentPolicy.label} content`}
              rows={8}
              value={currentDraft}
              onChange={(e) => setDrafts((prev) => ({ ...prev, [activeKey]: e.target.value }))}
              placeholder={`Enter ${currentPolicy.label} text...`}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0B1739] focus:outline-none"
            />
          )}

          {confirming ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
              <span className="font-semibold text-amber-900">Publish {currentPolicy.label} to the public website?</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold">Cancel</button>
                <button type="button" disabled={saving} onClick={handlePublish} className="inline-flex items-center gap-1 rounded-lg bg-[#F97316] px-3 py-1.5 font-bold text-white disabled:opacity-50">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {saving ? 'Publishing...' : 'Confirm Publish'}
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={() => setPreviewing((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700">
              <Eye className="h-3.5 w-3.5" /> {previewing ? 'Edit' : 'Preview'}
            </button>
            <button type="button" onClick={handleSaveDraft} className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B1739] px-4 py-2 text-xs font-bold text-[#0B1739]">
              <Save className="h-3.5 w-3.5" /> Save as Draft
            </button>
            <button type="button" disabled={saving} onClick={() => setConfirming(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#F97316] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              <UploadCloud className="h-3.5 w-3.5" /> Publish / Update
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
