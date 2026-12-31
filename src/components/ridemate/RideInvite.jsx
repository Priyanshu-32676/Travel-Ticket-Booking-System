import { Copy, Share2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getMyInvite } from '../../services/rideNoticeService';
import { whatsAppLink } from '../../utils/rideShare';
import { Button, Card, Failed, Skeleton, useLoad } from './ui';
import { BRAND } from '../../config/brand';

export default function RideInvite() {
  const { loading, data, error, reload } = useLoad(getMyInvite);
  const link = data ? `${window.location.origin}/ridemate?invite=${data.code}` : '';
  const text = (community) => `I use ${BRAND} RideMate to share rides${community ? ` with people from ${community}. After you join, ask for the community under Account` : ' and split the fuel cost'}: ${link}`;
  async function copy() { try { await navigator.clipboard.writeText(link); toast.success('Link copied'); } catch { toast.error('Select the link and copy it.'); } }
  return (
    <Card title="Invite people" text="Friends, classmates or people from your community. You send the link yourself: we message nobody, and there is no reward." id="invite" className="scroll-mt-20">
      {loading ? <Skeleton n={1} className="h-14" /> : error ? <Failed message={error} onRetry={reload} /> : (
        <>
          <label className="block text-sm font-semibold text-ink">Your link<input readOnly value={link} onFocus={(e) => e.target.select()} className="rm-input mt-1.5 font-normal" /></label>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button small href={whatsAppLink(text())} target="_blank" rel="noopener noreferrer" icon={Share2}>WhatsApp</Button><Button small variant="secondary" icon={Copy} onClick={copy}>Copy</Button>
            {data.communities.map((c) => <Button key={c.id} small variant="secondary" href={whatsAppLink(text(c.name))} target="_blank" rel="noopener noreferrer">Invite to {c.name}</Button>)}
          </div>
          <p className="mt-3 text-sm text-slate-600">{data.joined ? `${data.joined} ${data.joined === 1 ? 'person has' : 'people have'} joined with your link.` : 'Nobody has joined with your link yet.'}</p>
        </>
      )}
    </Card>
  );
}
