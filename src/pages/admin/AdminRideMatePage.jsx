import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Eye, X, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { RideOperationsPanel, RidePaymentsPanel, RideReportsPanel, RideReviewsPanel, RideSettingsPanel } from '../../components/ridemate/RideAdminPanels';
import { DEV_PREVIEW_DATA, isDevPreviewActive } from '../../services/rideDevPreview';
import { formatDocCategory, getRideDocSignedUrl } from '../../services/rideDocumentService';
import { getPendingRideVerifications, reviewRideDocument, reviewRideMembership, reviewRideVehicle } from '../../services/rideVerificationService';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'members', label: 'Member Verification' },
  { id: 'vehicles', label: 'Vehicle Verification' },
  { id: 'documents', label: 'Document Verification' },
  { id: 'rides', label: 'Rides' },
  { id: 'payments', label: 'Payments' },
  { id: 'reports', label: 'Safety Reports' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'settings', label: 'Settings' },
];

export default function AdminRideMatePage() {
  const [tab, setTab] = useState('overview');
  const [pending, setPending] = useState({ members: [], vehicles: [], documents: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [signedUrl, setSignedUrl] = useState(null);

  async function load() {
    setLoading(true);
    if (isDevPreviewActive()) {
      setPending({
        members: [DEV_PREVIEW_DATA.profile],
        vehicles: DEV_PREVIEW_DATA.vehicles,
        documents: DEV_PREVIEW_DATA.documents,
      });
      setLoading(false);
      return;
    }
    const { data, error } = await getPendingRideVerifications();
    if (error) toast.error(error);
    if (data) setPending(data);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function openDocDrawer(doc) {
    setSelectedDoc(doc);
    setSignedUrl(null);
    if (isDevPreviewActive()) return;
    const { data, error } = await getRideDocSignedUrl(doc.id);
    if (error) toast.error(error);
    else setSignedUrl(data?.signed_url ?? null);
  }

  async function handleDocAction(id, decision) {
    const reason = decision === 'rejected' ? window.prompt('Rejection reason (required):') : null;
    if (decision === 'rejected' && !reason) return;
    if (isDevPreviewActive()) {
      toast.success(`Preview: Document ${decision}`);
      setSelectedDoc(null);
      return;
    }
    const { error } = await reviewRideDocument(id, decision, reason);
    if (error) toast.error(error);
    else { toast.success(`Document ${decision}`); setSelectedDoc(null); load(); }
  }

  async function review(action, id, approve, approvedAs) {
    const reason = approve ? 'Approved' : window.prompt('Rejection reason (required):');
    if (!reason) return;
    if (approve && !window.confirm('Have you checked the documents for this approval?')) return;
    if (isDevPreviewActive()) { toast.success('Preview only: nothing was saved'); return; }
    const { error } = await action(id, approve ? approvedAs : 'rejected', reason);
    if (error) toast.error(error);
    else { toast.success(approve ? 'Approved' : 'Rejected'); load(); }
  }

  const q = search.trim().toLowerCase();
  const docs = (pending.documents || []).filter((d) => !q || formatDocCategory(d.doc_category).toLowerCase().includes(q));

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#101828]">
      <header className="border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 text-glow" aria-hidden="true" />
            <span className="text-lg font-bold">RideMate <span className="text-glow">Admin</span></span>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-semibold sm:text-sm">
            {ADMIN_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3 py-1.5 transition ${tab === t.id ? 'bg-action-700 text-white' : 'text-slate-300 hover:bg-white/10'}`}
              >
                {t.label}
              </button>
            ))}
            <Link to="/admin" className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-3 py-1.5 text-slate-200 hover:bg-white/10">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to YatraSetu Admin
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 sm:px-6">
        {tab === 'rides' ? <RideOperationsPanel /> : tab === 'payments' ? <RidePaymentsPanel /> : tab === 'reports' ? <RideReportsPanel /> : tab === 'reviews' ? <RideReviewsPanel /> : tab === 'settings' ? <RideSettingsPanel /> : (<>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-semibold text-[#667085]">Pending Members</div>
            <div className="mt-1 text-2xl font-bold text-[#101828]">{pending.members?.length ?? 0}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-semibold text-[#667085]">Pending Vehicles</div>
            <div className="mt-1 text-2xl font-bold text-[#101828]">{pending.vehicles?.length ?? 0}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-semibold text-[#667085]">Pending Documents</div>
            <div className="mt-1 text-2xl font-bold text-[#101828]">{docs.length}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-[#101828]">Verification Queue</h1>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by document type..."
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
          />
        </div>

        {loading ? <p className="text-sm text-[#667085]">Loading verification queue...</p> : (
          <div className="grid gap-6 lg:grid-cols-3">
            {(tab === 'overview' || tab === 'members') ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-[#101828]">Members ({pending.members?.length ?? 0})</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {(pending.members || []).map((m, i) => (
                    <li key={m.id || i} className="flex items-center justify-between border-b pb-2">
                      <span>{m.display_name}</span>
                      <span className="flex gap-3 text-xs font-semibold"><button type="button" onClick={() => review(reviewRideMembership, m.user_id, true, 'active')} className="text-[#15803D]">Approve</button><button type="button" onClick={() => review(reviewRideMembership, m.user_id, false)} className="text-rose-700">Reject</button></span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {(tab === 'overview' || tab === 'vehicles') ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-[#101828]">Vehicles ({pending.vehicles?.length ?? 0})</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {(pending.vehicles || []).map((v) => (
                    <li key={v.id} className="flex items-center justify-between border-b pb-2">
                      <span>{v.manufacturer} {v.model}</span>
                      <span className="flex gap-3 text-xs font-semibold"><button type="button" onClick={() => review(reviewRideVehicle, v.id, true, 'approved')} className="text-[#15803D]">Approve</button><button type="button" onClick={() => review(reviewRideVehicle, v.id, false)} className="text-rose-700">Reject</button></span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {(tab === 'overview' || tab === 'documents') ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-[#101828]">Documents ({docs.length})</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {docs.map((d) => (
                    <li key={d.id} className="flex items-center justify-between border-b pb-2">
                      <span>{formatDocCategory(d.doc_category)}</span>
                      <button type="button" onClick={() => openDocDrawer(d)} className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:underline">
                        <Eye className="h-3.5 w-3.5" /> Review
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
        </>)}
      </main>

      {selectedDoc ? (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/50">
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold text-[#101828]">{formatDocCategory(selectedDoc.doc_category)}</h3>
              <button type="button" onClick={() => setSelectedDoc(null)} aria-label="Close drawer"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 space-y-2 text-sm text-[#667085]">
              <p><strong>File:</strong> {selectedDoc.file_name}</p>
              <p><strong>Status:</strong> <span className="capitalize">{selectedDoc.status}</span></p>
              {selectedDoc.expires_at ? <p><strong>Expires:</strong> {selectedDoc.expires_at}</p> : null}
              {signedUrl ? (
                <a href={signedUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-white">
                  Open Secure 60s Preview
                </a>
              ) : (
                <p className="rounded-lg bg-slate-100 p-3 text-xs">Preview URL unavailable in dev preview or pending authorization.</p>
              )}
            </div>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => handleDocAction(selectedDoc.id, 'approved')} className="flex-1 rounded-xl bg-[#15803D] py-2.5 text-sm font-bold text-white">Approve</button>
              <button type="button" onClick={() => handleDocAction(selectedDoc.id, 'rejected')} className="flex-1 rounded-xl bg-[#DC2626] py-2.5 text-sm font-bold text-white">Reject</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
