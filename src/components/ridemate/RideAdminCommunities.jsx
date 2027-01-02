import { useState } from 'react';
import toast from 'react-hot-toast';
import { getRideAdminCommunities, removeCommunityMember, reviewCommunityMember, saveRideCommunity } from '../../services/rideCommunityService';
import { ago } from '../../utils/rideFormat';
import { COMMUNITY_KINDS } from './RideCommunities';
import RideLocationSelector from './RideLocationSelector';
import { Badge, Button, Card, CheckRow, Empty, Failed, Field, Notice, Sheet, Skeleton, ask, useLoad } from './ui';

const NEW = { id: null, name: '', kind: 'college', city: '', state: '', is_active: false, places: [] };

export default function RideAdminCommunities({ onMember }) {
  const { loading, data, error, reload } = useLoad(getRideAdminCommunities);
  const [form, setForm] = useState(null);
  if (loading) return <Skeleton n={2} />;
  if (!data) return <Failed message={error} onRetry={reload} />;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  async function run(promise, message) {
    const { error: failed } = await promise;
    if (failed) { toast.error(failed); return; }
    toast.success(message); setForm(null); reload();
  }
  async function decide(p, decision) {
    const reason = decision === 'approved' ? await ask({ title: `Approve ${p.name}?`, text: `${p.name} sees rides for ${p.community} for one year.${p.student ? ' A person has approved their college ID.' : ' They have no approved college ID.'}`, confirm: 'Approve' })
      : await ask({ title: decision === 'rejected' ? `Decline ${p.name}?` : `Remove ${p.name}?`, input: { label: 'Reason', hint: decision === 'rejected' ? 'The member reads this.' : '', min: 5 }, confirm: decision === 'rejected' ? 'Decline' : 'Remove', danger: true });
    if (reason) run(decision === 'removed' ? removeCommunityMember(p.id, reason) : reviewCommunityMember(p.id, decision, decision === 'approved' ? null : reason), 'Saved');
  }
  const people = (status) => data.people.filter((p) => p.status === status);
  const row = (p) => (
    <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm first:pt-0 last:pb-0">
      <span className="min-w-0 flex-1 max-sm:basis-full"><button type="button" onClick={() => onMember?.(p.user_id)} className="rm-link">{p.name}</button><span className="block text-slate-600">{p.community}, asked {ago(p.created_at)}</span></span>
      {p.student ? <Badge tone="green">College ID approved</Badge> : null}
      {p.status === 'pending' ? <><Button small onClick={() => decide(p, 'approved')}>Approve</Button><Button small variant="secondary" onClick={() => decide(p, 'rejected')}>Decline</Button></> : <Button small variant="secondary" onClick={() => decide(p, 'removed')}>Remove</Button>}
    </li>
  );
  return (
    <div className="space-y-5">
      <Notice tone="amber" title="Do not call a college a partner without a signed agreement">A community here only means that members can offer rides to each other. It does not say that the college takes part. Members see communities when “Communities” is on under Settings.</Notice>
      {people('pending').length ? <Card title="Waiting for a decision"><ul className="divide-y divide-slate-100">{people('pending').map(row)}</ul></Card> : null}
      <div className="flex justify-end"><Button small variant="secondary" onClick={() => setForm(NEW)}>Add a community</Button></div>
      {data.communities.length ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.communities.map((c) => <li key={c.id} className="rm-card flex items-start justify-between gap-3 p-4 text-sm"><div className="min-w-0"><p className="font-semibold text-ink">{c.name}</p><p className="mt-1 text-slate-600">{COMMUNITY_KINDS[c.kind]}, {c.city}</p><p className="mt-1 text-slate-700">{c.members} member{c.members === 1 ? '' : 's'}, {c.places.length} meeting point{c.places.length === 1 ? '' : 's'}</p></div><div className="flex flex-col items-end gap-2"><Badge tone={c.is_active ? 'green' : 'grey'}>{c.is_active ? 'Active' : 'Hidden'}</Badge><Button small variant="quiet" onClick={() => setForm(c)}>Edit</Button></div></li>)}
        </ul>
      ) : <Empty title="No communities yet" text="Add one after its rules are agreed." />}
      {people('approved').length ? <Card title="Members"><ul className="divide-y divide-slate-100">{people('approved').map(row)}</ul></Card> : null}
      <Sheet open={Boolean(form)} title={form?.id ? 'Edit community' : 'Add a community'} onClose={() => setForm(null)}>
        {form ? (
          <form onSubmit={(e) => { e.preventDefault(); run(saveRideCommunity(form), 'Community saved'); }} className="space-y-4">
            <Field label="Name"><input required minLength={3} maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} className="rm-input" /></Field>
            <Field label="Kind" hint={['college', 'university'].includes(form.kind) ? 'Members need an approved college ID first.' : ''}><select value={form.kind} onChange={(e) => set({ kind: e.target.value })} className="rm-input">{Object.entries(COMMUNITY_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="City"><input required minLength={2} maxLength={80} value={form.city} onChange={(e) => set({ city: e.target.value })} className="rm-input" /></Field><Field label="State"><input required minLength={2} maxLength={60} value={form.state} onChange={(e) => set({ state: e.target.value })} className="rm-input" /></Field></div>
            <CheckRow checked={form.is_active} onChange={(is_active) => set({ is_active })} label="Members can ask to join" />
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Meeting points (up to 10)</p>
              {form.places.map((p, i) => <p key={`${p.lat}${p.lon}`} className="flex items-center justify-between gap-3 text-sm text-slate-700">{p.name}<Button small variant="quiet" className="!text-rose-700" onClick={() => set({ places: form.places.filter((_, n) => n !== i) })}>Remove<span className="sr-only"> {p.name}</span></Button></p>)}
              {form.places.length < 10 ? <RideLocationSelector value={null} onChange={(v) => v && set({ places: [...form.places, { name: v.displayName.slice(0, 80), lat: v.latitude, lon: v.longitude }] })} placeholder="Add a gate or a bus stop" ariaLabel="Meeting point" /> : null}
            </div>
            <Button type="submit" className="w-full">Save community</Button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );
}
