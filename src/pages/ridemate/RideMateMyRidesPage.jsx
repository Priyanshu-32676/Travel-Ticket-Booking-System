import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CarFront, History, Inbox, TicketCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import RideBookingCard from '../../components/ridemate/RideBookingCard';
import RideOfferedCard from '../../components/ridemate/RideOfferedCard';
import { useRide } from '../../components/ridemate/rideContext';
import { Button, Empty, Failed, PageTitle, Skeleton, Tabs, useLoad } from '../../components/ridemate/ui';
import { getMyRideBookings } from '../../services/rideBookingService';
import { getMyRides } from '../../services/rideService';
import { isLiveBooking } from '../../utils/rideFormat';

const P = '/customer/ridemate';
const TABS = ['booked', 'requests', 'offered', 'history'];
const OPEN_RIDE = ['DRAFT', 'PUBLISHED', 'FULL', 'IN_PROGRESS'];
const EMPTY = {
  booked: { icon: TicketCheck, title: 'You have no upcoming bookings.', text: 'Rides you book appear here with the driver, the vehicle and your start code.', to: `${P}/find`, label: 'Find a ride' },
  requests: { icon: Inbox, title: 'No one has asked for a seat yet.', text: 'Passengers who want to join your rides appear here.', to: `${P}/offer`, label: 'Publish a ride' },
  offered: { icon: CarFront, title: 'You have no open rides.', text: 'Rides you publish and drafts you save appear here.', to: `${P}/offer`, label: 'Publish a ride' },
  history: { icon: History, title: 'No finished rides yet', text: 'Completed, declined and cancelled rides stay here.' },
};

export default function RideMateMyRidesPage() {
  const [params, setParams] = useSearchParams();
  const { role } = useRide();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : role === 'driver' ? 'offered' : 'booked';
  const [older, setOlder] = useState({ items: [], done: false, busy: false });
  const { loading, data, error, reload } = useLoad(useCallback(async () => {
    const [p, d, r] = await Promise.all([getMyRideBookings('passenger'), getMyRideBookings('driver'), getMyRides()]);
    return { data: { passenger: p.data, driver: d.data, rides: r.data }, error: p.error || d.error || r.error };
  }, []));

  const lists = useMemo(() => {
    if (!data) return {};
    const past = [...data.passenger, ...data.driver, ...older.items].filter((b) => !isLiveBooking(b.status)).map((b) => ({ id: b.id, at: b.departure_at, booking: b }));
    const rides = data.rides.filter((r) => !OPEN_RIDE.includes(r.status)).map((r) => ({ id: r.id, at: r.departure_at, ride: r }));
    return {
      booked: data.passenger.filter((b) => isLiveBooking(b.status)), requests: data.driver.filter((b) => isLiveBooking(b.status)),
      offered: data.rides.filter((r) => OPEN_RIDE.includes(r.status)).sort((a, b) => (a.departure_at < b.departure_at ? -1 : 1)),
      history: [...past, ...rides].sort((a, b) => (a.at < b.at ? 1 : -1)),
    };
  }, [data, older.items]);

  async function loadOlder() { // the first page of each list has 30 rows
    setOlder((o) => ({ ...o, busy: true }));
    const count = (list, asRole) => list.length + older.items.filter((b) => b.role === asRole).length;
    const [p, d] = await Promise.all([getMyRideBookings('passenger', count(data.passenger, 'passenger')), getMyRideBookings('driver', count(data.driver, 'driver'))]);
    if (p.error || d.error) toast.error(p.error || d.error);
    const more = [...p.data, ...d.data];
    setOlder((o) => ({ items: [...o.items, ...more], done: !p.error && !d.error && p.data.length < 30 && d.data.length < 30, busy: false }));
  }
  const mayHaveOlder = data && (data.passenger.length === 30 || data.driver.length === 30) && !older.done;

  const items = lists[tab] ?? [];
  const waiting = (lists.requests ?? []).filter((b) => b.status === 'REQUESTED').length;
  const empty = EMPTY[tab];
  return (
    <>
      <PageTitle title="My rides" className="max-sm:!mb-0" action={<Button to={role === 'driver' ? `${P}/offer` : `${P}/find`} small className="max-sm:hidden">{role === 'driver' ? 'Publish a ride' : 'Find a ride'}</Button>} />
      <Tabs label="My rides" even value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={[{ id: 'booked', label: 'Booked' }, { id: 'requests', label: 'Requests', count: waiting }, { id: 'offered', label: 'Offered' }, { id: 'history', label: 'History' }]} />
      {loading ? <Skeleton n={3} className="h-40" /> : error && !data ? <Failed message={error} onRetry={reload} /> : (
        <>
          {error ? <div className="mb-4"><Failed message={error} onRetry={reload} /></div> : null}
          {items.length ? (
            <ul className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {items.map((x) => <li key={x.id}>{tab === 'offered' ? <RideOfferedCard ride={x} onChange={reload} /> : tab === 'history' ? (x.booking ? <RideBookingCard booking={x.booking} /> : <RideOfferedCard ride={x.ride} />) : <RideBookingCard booking={x} />}</li>)}
            </ul>
          ) : <Empty icon={empty.icon} art="car" title={empty.title} text={empty.text} action={empty.to ? <Button to={empty.to}>{empty.label}</Button> : null} />}
          {tab === 'history' && mayHaveOlder ? <Button variant="secondary" busy={older.busy} onClick={loadOlder} className="mt-4 w-full">Show older rides</Button> : null}
        </>
      )}
    </>
  );
}
