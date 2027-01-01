// A small drawing of the vehicle type, not a photo of the vehicle. The same style as src/components/art/Vehicles.jsx, and readable on a light and on a dark surface.
const GLASS = '#BFD4F7', STEEL = '#DCE4F2', FRAME = '#6F84B5';

const Wheel = ({ x, y, r }) => <g transform={`translate(${x} ${y})`}><circle r={r} fill="#1A2747" stroke="#6F84B5" strokeWidth="1.6" /><circle r={r * 0.5} fill={STEEL} /></g>;

// Body, windows and wheels of each car: a short back, a boot, a high roof, three rows of seats.
const CARS = {
  hatchback: { body: 'M20 70V56C20 50 23 48 27 45L40 27C43 23 47 21 53 21H96C103 21 108 23 113 27L132 44 152 48C160 50 164 54 164 61V70C164 73 162 75 159 75H25C22 75 20 73 20 70Z', glass: ['M36 44 46 30C48 28 50 27 53 27H74V44Z', 'M80 27H95C100 27 104 29 107 32L120 44H80Z'], wheels: [50, 132], r: 13 },
  sedan: { body: 'M10 70V56C10 51 13 48 18 47L42 43 62 27C66 24 70 22 76 22H104C111 22 116 24 121 28L140 43 160 47C168 49 172 53 172 60V70C172 73 170 75 167 75H15C12 75 10 73 10 70Z', glass: ['M54 43 68 31C70 29 73 28 77 28H87V43Z', 'M93 28H104C109 28 112 29 115 32L128 43H93Z'], wheels: [44, 138], r: 13 },
  suv: { body: 'M14 70V46C14 42 16 39 19 37L30 19C32 16 35 14 40 14H106C112 14 116 16 120 20L138 40 158 44C165 46 168 50 168 56V70C168 73 166 75 163 75H19C16 75 14 73 14 70Z', glass: ['M30 37 38 23C39 21 41 20 43 20H70V37Z', 'M76 20H105C109 20 112 21 115 24L126 37H76Z'], wheels: [46, 136], r: 15, rack: 'M44 10H102' },
  muv: { body: 'M10 70V40C10 36 11 33 13 30L22 17C24 14 27 13 32 13H112C119 13 124 15 129 20L148 40 164 45C170 47 172 51 172 57V70C172 73 170 75 167 75H15C12 75 10 73 10 70Z', glass: ['M21 35 29 21C30 20 31 19 33 19H52V35Z', 'M58 19H84V35H58Z', 'M90 19H111C116 19 119 20 122 23L134 35H90Z'], wheels: [42, 138], r: 14 },
};
CARS.electric_car = CARS.hatchback;

const Car = ({ type, paint, shade }) => {
  const c = CARS[type] ?? CARS.hatchback;
  return (
    <>
      {c.rack ? <path d={c.rack} stroke={FRAME} strokeWidth="3" strokeLinecap="round" /> : null}
      <path d={c.body} fill={paint} /><path d={c.glass.join('')} fill={GLASS} />
      <path d="M22 62H162" stroke={shade} strokeWidth="5" strokeLinecap="round" /><path d="M154 51H163V57H152Z" fill="#FFF3DC" />
      {c.wheels.map((x) => <Wheel key={x} x={x} y={75} r={c.r} />)}
    </>
  );
};
const Motorcycle = ({ paint, shade }) => (
  <>
    <path d="M46 68 66 44H110L136 68M66 44 84 68H110" stroke={FRAME} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M122 28 136 68" stroke={FRAME} strokeWidth="5" strokeLinecap="round" />
    <path d="M36 38 74 37 82 46 50 50Z" fill={FRAME} /><path d="M80 34C88 26 108 25 118 31L123 41 100 50 78 46Z" fill={paint} /><path d="M74 50H108L102 68H80Z" fill={shade} />
    <path d="M112 25 126 21" stroke={FRAME} strokeWidth="4.5" strokeLinecap="round" /><path d="M122 29 133 31 129 40Z" fill="#FFF3DC" />
    <Wheel x={44} y={70} r={17} /><Wheel x={137} y={70} r={17} />
  </>
);
const Scooter = ({ paint, shade }) => (
  <>
    <path d="M120 24 136 68" stroke={FRAME} strokeWidth="5" strokeLinecap="round" />
    <path d="M30 56C30 40 44 36 60 36H78L92 62H116L109 29 119 25 133 66H92C88 72 82 74 74 74H42C34 72 30 66 30 56Z" fill={paint} /><path d="M32 54C34 62 60 62 82 54L90 66C86 72 80 74 74 74H42C34 72 31 64 32 54Z" fill={shade} />
    <path d="M34 34H76C82 34 82 40 76 40H40C34 40 32 36 34 34Z" fill={FRAME} /><path d="M106 24 124 19" stroke={FRAME} strokeWidth="4.5" strokeLinecap="round" /><path d="M119 28 130 31 126 39Z" fill="#FFF3DC" />
    <Wheel x={52} y={75} r={13} /><Wheel x={136} y={75} r={13} />
  </>
);

export function VehicleCardArtwork({ type = '', className = 'h-24 w-auto' }) {
  const [paint, shade] = type.startsWith('electric') ? ['#1FA971', '#11754D'] : ['#F26B2E', '#C2410C'];
  const Body = type.endsWith('motorcycle') ? Motorcycle : type.endsWith('scooter') ? Scooter : Car;
  return (
    <svg viewBox="0 0 180 100" fill="none" className={className} aria-hidden="true">
      <ellipse cx="90" cy="90" rx="74" ry="5" className="art-ground" /><Body type={type} paint={paint} shade={shade} />
      {type.startsWith('electric') ? <path d="M158 6 148 20H156L153 31 165 16H157Z" fill="#1FA971" /> : null}
    </svg>
  );
}
