import { useEffect, useState } from 'react';
import { Megaphone, Pause, Play } from 'lucide-react';
import { getDashboardAnnouncement } from '../../services/announcementService';

export default function CustomerAnnouncement() {
  const [message, setMessage] = useState('');
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let active = true;
    async function refresh() {
      if (document.visibilityState === 'hidden') return;
      const result = await getDashboardAnnouncement();
      if (active && !result.error) setMessage(result.data?.message || '');
    }
    refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  if (!message) return null;
  return (
    <section aria-label="Customer announcement" className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-brand-900">
      <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">
        <Megaphone className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Announcement</span>
      </span>
      <div className="min-w-0 flex-1 overflow-hidden">
        <span className="sr-only">{message}</span>
        <div aria-hidden="true" className={`announcement-scroll text-sm ${paused ? 'announcement-paused' : ''}`}>
          {message}
        </div>
      </div>
      <button
        type="button" onClick={() => setPaused(!paused)}
        className="shrink-0 rounded p-1 hover:bg-brand-100 focus-visible:outline focus-visible:outline-2 motion-reduce:hidden"
        aria-label={paused ? 'Play announcement' : 'Pause announcement'}
      >
        {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
      </button>
    </section>
  );
}
