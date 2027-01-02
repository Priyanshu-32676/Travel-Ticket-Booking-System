import { useId } from 'react';

// The kinds of vehicle as side views with light and shade. They show the kind, not the vehicle somebody owns.
// Each car: the outline, its windows, the line between the doors, the two wheels and their size.
const CARS = {
  hatchback: { body: 'M22 104C17 94 17 82 21 70C25 55 40 41 58 36C82 30 140 29 162 32C190 35 208 47 230 64C258 66 284 70 296 79C303 85 305 95 303 104C302 109 298 111 292 111H32C26 111 24 109 22 104Z', glass: ['M44 65C50 53 62 45 76 42C98 39 120 38 133 38V65Z', 'M141 38C172 39 190 48 212 65H141Z'], door: 'M137 38V104M60 70C56 82 58 94 66 104M219 68C216 80 214 92 212 104', wheels: [73, 245], r: 24, roof: 'M62 38C90 32 140 31 164 35' },
  sedan: { body: 'M14 104C10 96 10 84 14 77C17 70 26 67 42 65L72 63C92 45 112 37 150 36C184 35 204 43 232 62C262 65 288 70 300 78C308 84 310 94 308 104C307 109 302 111 296 111H24C18 111 16 108 14 104Z', glass: ['M84 63C100 49 120 43 147 42V63Z', 'M155 42C182 42 198 48 218 63H155Z'], door: 'M151 42V104M84 66C78 80 80 94 92 104M224 66C221 80 219 92 217 104', wheels: [70, 249], r: 24, roof: 'M100 44C116 39 140 38 156 38C178 38 192 42 204 48' },
  suv: { body: 'M18 102C14 90 14 74 18 62C22 43 34 29 52 25C90 20 150 20 172 24C196 28 214 42 232 58C262 60 290 64 301 73C308 80 309 92 307 102C306 107 302 109 296 109H28C22 109 20 107 18 102Z', glass: ['M36 58C41 43 50 35 64 33C80 31 96 31 107 31V58Z', 'M115 31H151V58H115Z', 'M159 31C181 33 195 43 212 58H159Z'], door: 'M111 31V102M155 31V102M62 64C56 78 58 92 68 102M221 62C218 76 216 90 214 102', wheels: [70, 248], r: 28, roof: 'M56 27C92 22 148 22 170 26', rack: 'M66 20H160', clad: true },
  muv: { body: 'M14 102C10 88 10 66 16 50C20 33 30 24 50 21C100 16 170 17 190 21C216 27 232 42 248 58C272 60 294 65 304 74C310 81 311 92 309 102C308 107 304 109 298 109H24C18 109 16 107 14 102Z', glass: ['M30 56C34 40 42 31 56 30L90 28V56Z', 'M98 28H142V56H98Z', 'M150 28H172C196 29 210 41 226 56H150Z'], door: 'M94 28V102M146 28V102M62 62C56 76 58 90 68 102M234 62C231 76 229 90 227 102', wheels: [70, 252], r: 26, roof: 'M54 23C104 18 168 19 188 23' },
};
CARS.electric_car = CARS.hatchback;

const spokes = (r) => [0, 72, 144, 216, 288].map((a) => <path key={a} d={`M0 ${-r * 0.12}L${r * 0.06} ${-r * 0.6}H${-r * 0.06}Z`} transform={`rotate(${a})`} stroke="#E8EDF8" strokeWidth={r * 0.13} strokeLinejoin="round" />);
const Wheel = ({ x, y, r, id, thin = false }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} fill={`url(#${id}t)`} /><circle r={r * (thin ? 0.76 : 0.7)} fill={thin ? '#26324F' : '#11182C'} stroke="#AEBBD6" strokeWidth={r * 0.08} />
    {spokes(r * (thin ? 1.1 : 1))}<circle r={r * 0.15} fill="#F5F8FF" />
  </g>
);

const Car = ({ type, id }) => {
  const c = CARS[type] ?? CARS.hatchback, y = 130 - c.r;
  return (
    <>
      {c.rack ? <path d={c.rack} stroke="#8D9CC0" strokeWidth="4" strokeLinecap="round" /> : null}
      <path d={c.body} fill={`url(#${id}p)`} />
      <clipPath id={`${id}c`}><path d={c.body} /></clipPath>
      <g clipPath={`url(#${id}c)`}>
        <path d="M0 72C90 64 220 64 320 78V88C220 76 90 76 0 84Z" fill="#fff" opacity=".2" /><path d={`M0 ${c.clad ? 92 : 98}H320V130H0Z`} fill={c.clad ? '#1A2340' : `url(#${id}s)`} opacity={c.clad ? 1 : 0.7} />
        {c.wheels.map((x) => <circle key={x} cx={x} cy={y} r={c.r + 5} fill="#0B1022" />)}
        <path d="M312 74C300 72 288 73 278 76C282 84 296 88 312 87Z" fill={`url(#${id}l)`} /><path d="M10 66H30C34 72 34 80 28 84H10Z" fill="#E5322D" /><path d="M10 70H26V74H10Z" fill="#FFB3A8" opacity=".8" />
      </g>
      <path d={c.glass.join('')} fill={`url(#${id}g)`} stroke="#0B1022" strokeWidth="2.5" strokeLinejoin="round" />
      <path d={c.roof} stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".55" /><path d={c.door} stroke="#0B1022" strokeWidth="1.3" opacity=".35" />
      <path d="M118 76H132M196 77H208" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".75" />
      {c.wheels.map((x) => <Wheel key={x} id={id} x={x} y={y} r={c.r} />)}
    </>
  );
};
const Motorcycle = ({ id }) => (
  <>
    <Wheel id={id} x={84} y={98} r={32} thin /><Wheel id={id} x={238} y={98} r={32} thin />
    <path d="M84 98 132 74M84 98H150" stroke="#56658E" strokeWidth="8" strokeLinecap="round" /><path d="M212 42 238 98" stroke={`url(#${id}m)`} strokeWidth="8" strokeLinecap="round" /><path d="M208 44C226 62 262 62 272 78C258 68 236 66 222 70Z" fill={`url(#${id}p)`} />
    <path d="M132 62H192L184 104H142C134 104 130 96 130 88Z" fill="#1B2440" /><path d="M146 70H180M145 78H179M145 86H178M146 94H176" stroke="#64739C" strokeWidth="3" strokeLinecap="round" /><circle cx="160" cy="94" r="13" fill={`url(#${id}m)`} /><circle cx="160" cy="94" r="6" fill="#45537B" />
    <path d="M178 84C186 112 168 114 148 113H92" stroke={`url(#${id}m)`} strokeWidth="7" strokeLinecap="round" /><path d="M88 106 120 109V118H88C82 118 82 106 88 106Z" fill={`url(#${id}m)`} />
    <path d="M58 46C72 40 92 42 106 48L150 54 146 66H112C92 66 72 58 58 46Z" fill={`url(#${id}p)`} /><path d="M62 42C84 38 118 40 148 48L146 56C118 54 88 54 66 48C62 47 60 44 62 42Z" fill="#141B33" />
    <path d="M140 54C148 30 184 24 208 38L214 52C204 66 172 70 144 64Z" fill={`url(#${id}p)`} /><path d="M152 44C166 32 188 32 202 40" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" opacity=".6" />
    <path d="M206 38 190 22M206 38 214 20" stroke="#1B2440" strokeWidth="5" strokeLinecap="round" /><path d="M182 22H196" stroke="#1B2440" strokeWidth="7" strokeLinecap="round" /><circle cx="216" cy="14" r="6" fill="#8D9CC0" />
    <path d="M212 34H226C234 36 236 50 226 54H214Z" fill="#1B2440" /><path d="M222 37C231 39 232 49 222 52Z" fill={`url(#${id}l)`} /><path d="M54 48 66 47 64 55Z" fill="#E5322D" />
  </>
);
const Scooter = ({ id }) => (
  <>
    <Wheel id={id} x={94} y={106} r={24} /><Wheel id={id} x={236} y={106} r={24} />
    <path d="M212 30 236 106" stroke={`url(#${id}m)`} strokeWidth="8" strokeLinecap="round" /><path d="M214 86C220 74 246 74 258 92C248 88 232 90 222 100Z" fill={`url(#${id}p)`} />
    <path d="M58 84C56 62 74 52 96 52H146C156 52 160 60 162 70C165 86 172 92 184 92H206L194 42 210 34 226 88C229 100 222 108 208 108H168C160 108 152 104 146 96C140 88 126 86 114 92C104 96 80 96 70 94C60 92 57 90 58 84Z" fill={`url(#${id}p)`} />
    <path d="M62 78C78 66 124 66 158 70C160 80 164 88 172 94H146C136 86 122 86 112 91L66 90C62 87 61 82 62 78Z" fill={`url(#${id}s)`} opacity=".55" /><path d="M74 60C94 55 124 55 146 57" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" opacity=".6" /><path d="M200 46 212 88" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".5" />
    <path d="M70 46C90 38 132 38 150 44C156 47 154 54 148 54H78C68 54 64 49 70 46Z" fill="#141B33" /><path d="M170 99H206" stroke="#1B2440" strokeWidth="5" strokeLinecap="round" />
    <path d="M206 34 188 22M207 32 216 16" stroke="#1B2440" strokeWidth="5" strokeLinecap="round" /><path d="M180 22H194" stroke="#1B2440" strokeWidth="7" strokeLinecap="round" /><circle cx="218" cy="11" r="6" fill="#8D9CC0" />
    <path d="M202 28H218C226 31 227 43 218 47H206Z" fill={`url(#${id}p)`} /><path d="M214 31C222 33 223 42 215 44Z" fill={`url(#${id}l)`} /><path d="M58 70 68 68 66 78 59 79Z" fill="#E5322D" />
  </>
);

// The colour a member wrote for the vehicle, as light, body and shade. Without one it is our orange, or green for an electric one.
const PAINTS = [
  [/white|pearl|cream/i, ['#FFFFFF', '#E3E8F2', '#A9B4CB']], [/silver/i, ['#F4F6FB', '#BAC4D6', '#7C89A4']], [/gr[ea]y|steel|titanium/i, ['#AEB8CC', '#6F7C97', '#3F4A63']], [/black|night/i, ['#56617E', '#262E45', '#0E1426']],
  [/maroon|wine/i, ['#C96A78', '#8A1F34', '#500E1D']], [/red/i, ['#FF8A80', '#D3262E', '#8A1118']], [/orange|copper/i, ['#FFB27A', '#F26B2E', '#A8360A']], [/yellow|gold/i, ['#FFE79A', '#F0B429', '#A87108']],
  [/green|olive/i, ['#8FE0B4', '#2C9463', '#125237']], [/blue|navy/i, ['#96B8FF', '#2F62D0', '#173684']], [/brown|beige|bronze/i, ['#D9BFA3', '#96714E', '#573D25']], [/purple|violet/i, ['#C4A8FF', '#6F45C9', '#3E2382']],
];
export function VehicleCardArtwork({ type = '', colour = '', className = 'h-24 w-auto' }) {
  const id = useId().replace(/:/g, '');
  const electric = type.startsWith('electric');
  const paint = PAINTS.find(([name]) => name.test(colour))?.[1] ?? (electric ? ['#7CF0C0', '#1FA971', '#0C5F41'] : ['#FFB27A', '#F26B2E', '#A8360A']);
  const Body = type.endsWith('motorcycle') ? Motorcycle : type.endsWith('scooter') ? Scooter : Car;
  const fade = (key, stops, box = { x2: 0, y2: 1 }) => <linearGradient id={`${id}${key}`} x1="0" y1="0" {...box}>{stops.map((c, i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={c} />)}</linearGradient>;
  return (
    <svg viewBox="0 0 320 144" fill="none" className={className} aria-hidden="true">
      <defs>{fade('p', paint)}{fade('s', [paint[1], paint[2]])}{fade('g', ['#8FB6F2', '#31487F', '#16213F'], { x2: 0.35, y2: 1 })}{fade('m', ['#F2F5FC', '#8D9CC0', '#56658E'])}{fade('l', ['#FFFFFF', '#FFE9BF'], { x2: 1, y2: 0 })}{fade('t', ['#323D5C', '#0B1022'])}</defs>
      <ellipse cx="160" cy="131" rx="146" ry="8" fill="#060C22" opacity=".22" /><Body type={type} id={id} />
      {electric ? <g transform="translate(286 4)"><circle cx="14" cy="14" r="14" fill="#1FA971" /><path d="M16 5 8 16H14L12 23 20 12H14Z" fill="#fff" /></g> : null}
    </svg>
  );
}
