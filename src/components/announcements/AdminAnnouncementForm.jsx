import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import {
  getDashboardAnnouncement,
  setDashboardAnnouncement,
} from '../../services/announcementService';

export default function AdminAnnouncementForm() {
  const [message, setMessage] = useState('');
  const [published, setPublished] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    getDashboardAnnouncement().then((result) => {
      if (!active) return;
      if (result.error) setError(result.error);
      else {
        const current = result.data?.message || '';
        setMessage(current);
        setPublished(current);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function publish(value) {
    setSaving(true);
    setError('');
    setNotice('');
    const result = await setDashboardAnnouncement(value);
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    const saved = value.trim();
    setPublished(saved);
    setMessage(saved);
    setNotice(saved ? 'Announcement published.' : 'Announcement removed.');
  }

  return (
    <section className="card-surface space-y-4 p-6" aria-labelledby="announcement-heading">
      <div>
        <h2 id="announcement-heading" className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          <Megaphone className="h-5 w-5 text-brand-700" aria-hidden="true" />
          Customer announcement
        </h2>
        <p className="mt-1 text-sm text-slate-600">Publish a scrolling message on every customer dashboard.</p>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); if (message.trim()) publish(message); }} className="space-y-3">
        <div>
          <label htmlFor="customer-announcement" className="field-label">Message</label>
          <textarea
            id="customer-announcement" className="field-input" rows={3} maxLength={280}
            value={message} onChange={(event) => setMessage(event.target.value)}
            disabled={loading || saving} placeholder="Write a message for customers"
          />
          <p className="mt-1 text-xs text-slate-500">{message.length}/280 characters</p>
        </div>
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        {notice ? <p role="status" className="text-sm text-emerald-700">{notice}</p> : null}
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="btn-primary" disabled={loading || saving || !message.trim() || message.trim() === published}>
            {saving ? 'Saving...' : 'Publish message'}
          </button>
          <button type="button" className="btn-secondary" disabled={loading || saving || !published} onClick={() => publish('')}>
            Remove message
          </button>
        </div>
      </form>
    </section>
  );
}
