import Landscape from './Landscape';

// Stands where the map comes as soon as both places are known.
export default function RoadAhead({ children }) {
  return <div className="v-ahead"><Landscape type="car" /><p>{children}</p></div>;
}
