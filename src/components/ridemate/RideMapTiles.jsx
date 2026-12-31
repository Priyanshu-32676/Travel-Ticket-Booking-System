import { TileLayer } from 'react-leaflet';

// The background map comes from OpenStreetMap, which needs no key. Geoapify's free plan asks for the credit.
export default function RideMapTiles() {
  return (
    <TileLayer
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors | Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a>'
      maxZoom={19}
    />
  );
}
