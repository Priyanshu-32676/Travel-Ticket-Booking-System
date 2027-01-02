// Our own drawings of the five ways to travel. Flat shapes in the colours of the brand, all facing right, wheels that can turn.
const INK = '#101D3D', GLOW = '#F58236', FIRE = '#F26B2E', GLASS = '#BFD4F7', STEEL = '#DCE4F2';

const Wheel = ({ x, y, r }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} fill="#1A2747" stroke="#52648F" strokeWidth="1.2" /><circle r={r * 0.56} fill={STEEL} />
    <g className="art-wheel"><path d={`M${-r * 0.5} 0H${r * 0.5}M0 ${-r * 0.5}V${r * 0.5}`} stroke="#7F90B2" strokeWidth={r * 0.16} strokeLinecap="round" /></g>
  </g>
);

const Car = () => (
  <>
    <g className="art-body">
      <path d="M8 60C8 49 13 46 27 43L50 23C55 19 61 17 69 17H112C121 17 127 19 133 24L154 42 178 46C189 48 193 53 193 61V66C193 70 190 72 186 72H15C11 72 8 70 8 66Z" fill={FIRE} />
      <path d="M8 60H193V66C193 70 190 72 186 72H15C11 72 8 70 8 66Z" fill="#C2410C" />
      <path d="M58 42 69 28C71 25 73 24 77 24H93V42Z" fill={GLASS} /><path d="M99 24H112C118 24 121 25 125 29L139 42H99Z" fill={GLASS} />
      <circle cx="82" cy="33" r="5" fill="#7A4A2B" /><path d="M73 42C73 37 91 37 91 42Z" fill={INK} /><circle cx="112" cy="33" r="5" fill="#5B3520" /><path d="M103 42C103 37 121 37 121 42Z" fill="#2F56A8" />
      <path d="M96 24V66" stroke="#C2410C" strokeWidth="2" /><path d="M102 49H110M70 49H78" stroke="#FFD3B0" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M180 50C187 51 189 53 190 57H178Z" fill="#FFF3DC" /><path d="M9 53H19V58H8Z" fill="#DC2626" />
    </g>
    <Wheel x={48} y={72} r={14} /><Wheel x={152} y={72} r={14} />
  </>
);

// The rider and a friend, both with a helmet.
const Bike = () => (
  <>
    <g className="art-body">
      <path d="M44 90 62 66H112L134 90" stroke="#3B4D78" strokeWidth="6" fill="none" strokeLinejoin="round" strokeLinecap="round" /><path d="M120 52 138 90" stroke="#8FA1C4" strokeWidth="5" strokeLinecap="round" />
      <path d="M34 62 72 61 78 68 46 72Z" fill="#8FA1C4" /><path d="M78 58C84 50 104 48 114 54L120 64 96 74 76 70Z" fill={FIRE} /><path d="M70 72H102L96 88H76Z" fill="#52648F" />
      <path d="M114 48 127 44" stroke="#8FA1C4" strokeWidth="4" strokeLinecap="round" /><path d="M122 52 132 54 128 62Z" fill="#FFF3DC" />
      <path d="M44 40C44 32 60 32 61 42L62 62H46Z" fill="#4E7BD9" /><path d="M54 62 74 68 72 86" stroke="#4562A3" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M56 45 76 50" stroke="#4E7BD9" strokeWidth="6" strokeLinecap="round" />
      <path d="M72 36C74 28 90 28 92 38L90 62H72Z" fill="#E9EEF8" /><path d="M82 62 102 66 98 86" stroke="#5B74AE" strokeWidth="8.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M86 40 102 51 120 47" stroke="#C9D5EC" strokeWidth="6.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="53" cy="23" r="11" fill={GLOW} /><path d="M55 19H64V27H57Z" fill="#26365F" /><circle cx="83" cy="15" r="12" fill="#F4F7FD" /><path d="M85 10H95V19H87Z" fill="#26365F" /><path d="M72 13C75 4 91 4 94 9Z" fill={FIRE} />
    </g>
    <Wheel x={42} y={92} r={17} /><Wheel x={138} y={92} r={17} />
  </>
);

const Scooty = () => (
  <>
    <g className="art-body">
      <path d="M118 50 132 92" stroke="#8FA1C4" strokeWidth="5" strokeLinecap="round" /><path d="M30 78C30 62 44 58 60 58H78L92 84H118L110 52 120 48 132 88H92C88 94 82 96 74 96H40C33 94 30 88 30 78Z" fill={GLOW} /><path d="M34 56H74C80 56 80 62 74 62H40C34 62 32 58 34 56Z" fill="#52648F" />
      <path d="M106 46 122 42" stroke="#52648F" strokeWidth="4.5" strokeLinecap="round" /><path d="M118 52 128 55 125 63Z" fill="#FFF3DC" />
      <path d="M50 30C52 22 68 22 70 32L68 58H50Z" fill="#4E7BD9" /><path d="M60 58 84 62 94 82" stroke="#26365F" strokeWidth="8.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M64 35 84 48 108 45" stroke="#7FA2EE" strokeWidth="6.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="61" cy="11" r="12" fill="#F4F7FD" /><path d="M63 6H73V15H65Z" fill="#26365F" /><path d="M50 9C53 0 69 0 72 5Z" fill={FIRE} />
    </g>
    <Wheel x={50} y={96} r={13} /><Wheel x={133} y={96} r={13} />
  </>
);

const Train = () => (
  <g className="art-body">
    <path d="M0 14H150C186 14 212 40 220 62C221 66 219 68 215 68H0Z" fill="#F4F7FD" /><path d="M0 46H212L220 62C221 66 219 68 215 68H0Z" fill={FIRE} /><path d="M0 60H219C220 66 219 68 215 68H0Z" fill={INK} />
    <path d="M158 22C176 26 190 36 199 46H168C162 46 158 43 158 38Z" fill={INK} /><path d="M164 27C174 30 184 36 190 42H172C167 42 164 40 164 36Z" fill="#7FA2EE" />
    {[10, 36, 62, 88].map((x) => <rect key={x} x={x} y="24" width="18" height="15" rx="4" fill={GLASS} />)}<rect x="116" y="22" width="18" height="38" rx="3" fill="#DCE4F2" stroke="#A9B7D3" strokeWidth="1.5" />
    <circle cx="209" cy="57" r="3" fill="#FFF3DC" /><path d="M20 68H46V74H20ZM90 68H116V74H90ZM160 68H186V74H160Z" fill="#3B4D78" />
  </g>
);

const Plane = () => (
  <g className="art-float">
    <path d="M22 18 40 16 58 42 40 44Z" fill={FIRE} /><path d="M24 44C30 38 44 36 60 36H150C176 36 196 46 198 53C196 60 178 64 156 64H58C40 64 26 56 24 44Z" fill="#F4F7FD" /><path d="M27 52C36 56 50 57 70 57H196C188 62 174 64 156 64H58C42 64 31 59 27 52Z" fill="#CBD7EC" />
    <path d="M168 40C180 42 189 46 194 50H176C171 50 168 47 168 44Z" fill={INK} />{[72, 86, 100, 114, 128, 142].map((x) => <rect key={x} x={x} y="43" width="7" height="8" rx="3.5" fill="#7FA2EE" />)}
    <path d="M92 56H130L84 90H68Z" fill="#4E7BD9" /><path d="M106 36 84 14H96L130 36Z" fill="#A9B7D3" /><rect x="96" y="70" width="24" height="9" rx="4.5" fill="#8FA1C4" />
  </g>
);

const Bus = () => (
  <>
    <g className="art-body">
      <path d="M6 20C6 13 11 9 18 9H176C189 9 194 15 197 27L202 50V74C202 78 199 80 195 80H14C9 80 6 78 6 74Z" fill="#F4F7FD" /><path d="M6 52H202V66H6Z" fill={GLOW} /><path d="M6 66H202V74C202 78 199 80 195 80H14C9 80 6 78 6 74Z" fill={INK} />
      {[16, 46, 76, 106].map((x) => <rect key={x} x={x} y="19" width="25" height="25" rx="4" fill={GLASS} />)}<rect x="138" y="19" width="22" height="58" rx="3" fill="#BFD4F7" stroke="#A9B7D3" strokeWidth="1.5" /><path d="M168 19H177C184 19 187 22 189 29L192 46H168Z" fill="#7FA2EE" />
      <rect x="194" y="56" width="8" height="8" rx="3" fill="#FFF3DC" /><rect x="5" y="55" width="5" height="9" rx="2" fill="#DC2626" />
    </g>
    <Wheel x={48} y={80} r={13} /><Wheel x={166} y={80} r={13} />
  </>
);

const ART = { car: [Car, '0 0 200 88'], bike: [Bike, '18 0 142 111'], scooty: [Scooty, '24 -4 126 115'], train: [Train, '0 8 222 70'], flight: [Plane, '16 10 188 84'], bus: [Bus, '0 4 208 92'] };
export default function Vehicle({ type, className = '' }) {
  const [Drawing, box] = ART[type];
  return <svg viewBox={box} fill="none" aria-hidden="true" className={`art ${className}`}><Drawing /></svg>;
}
