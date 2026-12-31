import { useOnScreen } from '../../hooks/useInView';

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

// A car and a bike cross the bridge together from time to time.
function BridgeRide() {
  return (
    <svg className="bridge-train" viewBox="0 0 150 18">
      <path d="M70 12V8C70 7 71 6 72 6H79L85 1H101L108 6L117 7.5C119 8 120 9 120 11V12Z" fill="#FF9A5C" /><path d="M82 6L86 2.6H92V6ZM94 2.6H100L104 6H94Z" fill="#0B1739" />
      <circle cx="80" cy="12.5" r="3.4" fill="#E2E8F5" /><circle cx="109" cy="12.5" r="3.4" fill="#E2E8F5" />
      <path d="M20 12L25 6H33L38 12M33 6L31 3H35" fill="none" stroke="#E2E8F5" strokeWidth="1.8" /><path d="M23 5.5L25 0H29L31 5.5Z" fill="#7FA2EE" />
      <circle cx="19" cy="12.5" r="3" fill="none" stroke="#E2E8F5" strokeWidth="1.6" /><circle cx="38" cy="12.5" r="3" fill="none" stroke="#E2E8F5" strokeWidth="1.6" />
    </svg>
  );
}

export default function SetuBridge() {
  const [ref, on] = useOnScreen();
  return (
    <div ref={ref} aria-hidden="true" className={`bridge ${on ? '' : 'scene-paused'}`}>
      <span className="bridge-glow" />
      <BridgeRide />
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
