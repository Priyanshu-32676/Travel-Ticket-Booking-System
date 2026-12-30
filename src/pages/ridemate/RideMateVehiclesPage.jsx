import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Car } from 'lucide-react';
import toast from 'react-hot-toast';
import RideMateLayout from '../../components/ridemate/RideMateLayout';
import { VehicleCardArtwork } from '../../components/ridemate/RideMateArtwork';
import { DEV_PREVIEW_DATA, isDevPreviewActive } from '../../services/rideDevPreview';
import { deactivateRideVehicle, getMyRideVehicles, TWO_WHEELER_TYPES } from '../../services/rideVehicleService';

export default function RideMateVehiclesPage() {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    if (isDevPreviewActive()) {
      setVehicles(DEV_PREVIEW_DATA.vehicles);
      setLoading(false);
      return;
    }
    const { data } = await getMyRideVehicles();
    setVehicles(data);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDeactivate(id) {
    if (isDevPreviewActive()) {
      toast.success('Preview mode: vehicle deactivation simulated.');
      return;
    }
    const { error } = await deactivateRideVehicle(id);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('Vehicle deactivated.');
    load();
  }

  return (
    <RideMateLayout previewMode={isDevPreviewActive()}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#101828]">My Vehicles</h1>
          <p className="text-sm text-[#667085]">Manage your vehicles and keep their verification documents up to date.</p>
        </div>
        <Link to="/customer/ridemate/vehicles/new" className="inline-flex items-center gap-2 rounded-xl bg-action-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-action-800">
          <Plus className="h-4 w-4" /> Add Vehicle
        </Link>
      </div>

      {loading ? (
        <p className="mt-8 text-center text-sm text-[#667085]">Loading vehicles...</p>
      ) : vehicles.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Car className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-[#101828]">No vehicles registered yet.</h2>
          <p className="mt-1 text-sm text-[#667085]">Add your bike, scooter or car to start preparing for shared journeys.</p>
          <Link to="/customer/ridemate/vehicles/new" className="mt-5 inline-block rounded-xl bg-action-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-action-800">
            Register Your First Vehicle
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          {vehicles.map((v) => {
            const maxPassengers = TWO_WHEELER_TYPES.includes(v.vehicle_type) ? 1 : Math.max(0, v.registered_seating_capacity - 1);
            return (
              <div key={v.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#101828]">{v.manufacturer} {v.model}</h2>
                    <p className="text-xs capitalize text-[#667085]">{v.vehicle_type.replace(/_/g, ' ')} &bull; {v.vehicle_colour} &bull; {v.fuel_type}</p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-[#15803D]">{v.verification_status}</span>
                </div>
                <div className="my-3 flex justify-center">
                  <VehicleCardArtwork type={v.vehicle_type} />
                </div>
                <div className="text-xs text-[#667085]">
                  Reg: <strong className="text-[#101828]">{v.registration_number.slice(0, 4)}****{v.registration_number.slice(-2)}</strong> &bull;
                  Max Passengers: <strong className="text-[#101828]">{maxPassengers}</strong> (Capacity: {v.registered_seating_capacity})
                </div>
                {v.is_active ? (
                  <button type="button" onClick={() => handleDeactivate(v.id)} className="mt-4 text-xs font-semibold text-[#DC2626] hover:underline">
                    Deactivate Vehicle
                  </button>
                ) : (
                  <span className="mt-4 inline-block text-xs font-medium text-slate-400">Inactive</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </RideMateLayout>
  );
}
