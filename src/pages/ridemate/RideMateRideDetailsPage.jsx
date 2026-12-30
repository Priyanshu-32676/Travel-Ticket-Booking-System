import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Calendar, Clock, MapPin, ShieldCheck, Users } from 'lucide-react';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import RideBookingForm from '../../components/ridemate/RideBookingForm';
import RideRouteMap from '../../components/ridemate/RideRouteMap';
import { getDevPreviewRides, isDevPreviewActive } from '../../services/rideDevPreview';
import { TWO_WHEELER_TYPES } from '../../services/rideVehicleService';
import { getRideDetails } from '../../services/rideService';
import { LUGGAGE_LABELS } from '../../utils/rideFormat';

export default function RideMateRideDetailsPage() {
  const { rideId } = useParams();
  const { state: search } = useLocation();
  const previewMode = isDevPreviewActive();
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    if (previewMode) {
      const found = getDevPreviewRides().find((r) => r.ride_id === rideId) || null;
      if (!found) setError('Ride not found or unavailable.');
      else setRide(found);
      setLoading(false);
      return;
    }
    getRideDetails(rideId).then(({ data, error: rpcErr }) => {
      setLoading(false);
      if (rpcErr || !data) setError(rpcErr || 'Ride not found or unavailable.');
      else setRide(data);
    });
  }, [rideId, previewMode]);

  if (loading) {
    return (
      <RideMateLayout previewMode={previewMode}>
        <div className="h-64 animate-pulse rounded-3xl border border-slate-200 bg-white p-6" />
      </RideMateLayout>
    );
  }

  if (error || !ride) {
    return (
      <RideMateLayout previewMode={previewMode}>
        <div className="mx-auto max-w-xl rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#101828]">Ride Unavailable</h1>
          <p className="mt-2 text-sm text-[#667085]">{error || 'This ride is no longer available.'}</p>
          <Link to={previewMode ? '/customer/ridemate/find?preview=1' : '/customer/ridemate/find'} className="mt-5 inline-block rounded-xl bg-action-700 px-5 py-2.5 text-sm font-bold text-white">
            Back to Search
          </Link>
        </div>
      </RideMateLayout>
    );
  }

  const isUnavailable = ride.status === 'cancelled' || ride.status === 'expired' || (ride.remaining_seats === 0 && !search?.pickup);

  return (
    <RideMateLayout previewMode={previewMode}>
      <div className="mb-4">
        <Link to={previewMode ? '/customer/ridemate/find?preview=1' : '/customer/ridemate/find'} className="text-xs font-bold text-ink hover:underline">
          &larr; Back to Find a Ride
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">
                {ride.driver_initials || 'DR'}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold text-[#101828]">{ride.driver_name || 'Verified Member'}</h1>
                  {ride.driver_verified ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700"><ShieldCheck className="h-3 w-3" /> Verified</span> : null}
                </div>
                <div className="font-mono text-xs text-[#667085]">{ride.ride_reference}</div>
                {ride.driver_completed_rides != null ? <div className="text-xs text-[#667085]">{ride.driver_rating ? `${ride.driver_rating} ★ (${ride.driver_review_count}) · ` : 'No ratings yet · '}{ride.driver_completed_rides} completed ride{ride.driver_completed_rides === 1 ? '' : 's'}</div> : null}
              </div>
            </div>
            {ride.status !== 'published' ? (
              <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold uppercase text-rose-700">{ride.status}</span>
            ) : null}
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#101828]"><MapPin className="h-4 w-4 text-action-700" /> {ride.pickup_name} {ride.pickup_area ? `(${ride.pickup_area})` : ''}</div>
            {ride.stops?.length ? <div className="pl-6 text-[#667085]">Stops: {ride.stops.join(' • ')}</div> : null}
            <div className="flex items-center gap-2 font-bold text-[#101828]"><MapPin className="h-4 w-4 text-[#12B76A]" /> {ride.destination_name} {ride.destination_area ? `(${ride.destination_area})` : ''}</div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-1 text-[#667085]"><Calendar className="h-3.5 w-3.5" /> Departure</div>
              <div className="mt-1 font-bold text-[#101828]">
                {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(ride.departure_at))} IST
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-1 text-[#667085]"><Clock className="h-3.5 w-3.5" /> Published Estimate</div>
              <div className="mt-1 font-bold text-[#101828]">{ride.distance_km ? `${ride.distance_km} km • ` : ''}{ride.duration_minutes ? `${ride.duration_minutes} mins` : '—'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center gap-1 text-[#667085]"><Users className="h-3.5 w-3.5" /> Available Seats</div>
              <div className="mt-1 font-bold text-[#101828]">{ride.remaining_seats ?? 0}</div>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 p-4 text-xs">
            <VehicleCardArtwork type={ride.vehicle_type} />
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#101828]">{ride.manufacturer} {ride.model} ({ride.vehicle_colour})</div>
              <div>Registration: <strong className="whitespace-nowrap font-mono text-[#101828]">{ride.masked_registration || 'Masked'}</strong></div>
              <div>Luggage: <strong>{LUGGAGE_LABELS[ride.luggage_allowance] || ride.luggage_allowance || 'Standard'}</strong> &bull; Visibility: <strong>{ride.visibility === 'COLLEGE_ONLY' ? 'College Only' : 'Public'}</strong></div>
              {ride.helmet_available != null && TWO_WHEELER_TYPES.includes(ride.vehicle_type) ? <div>Helmet: <strong>{ride.helmet_available ? 'Spare helmet available' : 'Bring your own helmet'}</strong></div> : null}
            </div>
          </div>

          {ride.smoking_allowed != null ? (
            <p className="text-xs text-[#667085]">
              {ride.ac_available ? 'AC available' : 'No AC'} &bull; {ride.smoking_allowed ? 'Smoking allowed' : 'No smoking'} &bull; {ride.pets_allowed ? 'Pets allowed' : 'No pets'} &bull; Driver waits up to {ride.waiting_time_minutes} min
            </p>
          ) : null}
          {ride.notes ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{ride.notes}</p> : null}

          {ride.is_owner ? (
            <Link to="/customer/ridemate/rides?tab=requests" className="btn-primary w-full justify-center">See requests for my rides</Link>
          ) : previewMode || (isUnavailable && !ride.my_booking_id) ? (
            <button type="button" disabled className="w-full cursor-not-allowed rounded-xl bg-slate-200 py-3 text-sm font-bold text-slate-600">
              {isUnavailable ? 'Ride Unavailable' : 'Request to Join — Sample Ride'}
            </button>
          ) : <RideBookingForm ride={ride} initial={search || {}} />}
        </div>

        <div className="space-y-2 lg:col-span-5">
          {ride.pickup_lat && ride.dest_lat ? (
            <>
              <RideRouteMap
                pickup={{ latitude: ride.pickup_lat, longitude: ride.pickup_lon, displayName: ride.pickup_name }}
                destination={{ latitude: ride.dest_lat, longitude: ride.dest_lon, displayName: ride.destination_name }}
              />
              <p className="text-[11px] text-[#667085]">Approximate privacy-safe route preview. Exact pickup coordinates are shared only after confirmation.</p>
            </>
          ) : null}
        </div>
      </div>
    </RideMateLayout>
  );
}
