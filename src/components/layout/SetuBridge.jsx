import { useOnScreen } from '../../hooks/useInView';
import Vehicle from '../art/Vehicles';

// A fine-line suspension span that sits in the empty base of a navy hero.
const DECK = 100;
const TOWERS = [360, 1080];

function cableHeight(x) {
  if (x < TOWERS[0]) return DECK - 88 * (x / TOWERS[0]) ** 2;
  if (x > TOWERS[1]) return DECK - 88 * ((1440 - x) / (1440 - TOWERS[1])) ** 2;
  return 12 + 78 * (1 - ((x - 720) / 360) ** 2);
}

const STOPS = Array.from({ length: 71 }, (_, i) => (i + 1) * 20);
const CABLE = [0, ...STOPS, 1440].map((x, i) => `${i ? 'L' : 'M'}${x} ${cableHeight(x).toFixed(1)}`).join('');
const HANGERS = STOPS.filter((x) => !TOWERS.includes(x)).map((x) => `M${x} ${cableHeight(x).toFixed(1)}V${DECK}`).join('');

export default function SetuBridge() {
  const [ref, on] = useOnScreen();
  return (
    <div ref={ref} aria-hidden="true" className={`bridge ${on ? '' : 'scene-paused'}`}>
      <span className="bridge-glow" />
      <span className="bridge-ride"><Vehicle type="car" /><Vehicle type="bike" /></span>
      <svg
      viewBox="0 0 1440 120"
      preserveAspectRatio="none"
      className="absolute bottom-0 left-1/2 h-20 w-full min-w-[900px] -translate-x-1/2 text-ink-line sm:h-28"
      fill="none"
      stroke="currentColor"
    >
      <path d={HANGERS} strokeWidth="1" opacity="0.6" />
      <path d={CABLE} strokeWidth="2" />
      <path d={`M0 ${DECK}H1440M0 ${DECK + 6}H1440`} strokeWidth="1.5" />
      <path d={TOWERS.map((x) => `M${x} 4V120`).join('')} strokeWidth="5" />
    </svg>
    </div>
  );
}
