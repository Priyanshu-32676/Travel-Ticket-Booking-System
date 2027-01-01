import { useId } from 'react';
import { useOnScreen } from '../../hooks/useInView';
import { BRAND } from '../../config/brand';

const HOUSES = [[10, 60, 44], [60, 92, 36], [104, 48, 52], [164, 110, 40], [214, 70, 48], [272, 128, 34], [316, 56, 58], [384, 96, 42], [436, 66, 50], [496, 118, 38], [544, 52, 46]];
const TREES = [40, 150, 230, 340, 470, 560];

const windows = (x, h, w, lit) => Array.from({ length: Math.floor(h / 22) }, (_, i) => (Boolean(i % 3) === lit ? '' : `M${x + 8 + (i % 2) * (w / 2 - 4)} ${149 - h + i * 20}h7v9h-7z`)).join('');

function Town() {
  return (
    <g>
      {HOUSES.map(([x, h, w]) => (
        <g key={x}>
          <rect x={x} y={140 - h} width={w} height={h} rx="3" fill="#1B2F61" />
          {[true, false].map((lit) => <path key={lit} d={windows(x, h, w, lit)} fill={lit ? '#FFC79E' : '#31487F'} />)}
        </g>
      ))}
    </g>
  );
}

const Trees = () => TREES.map((x) => <g key={x}><rect x={x + 9} y="42" width="4" height="22" rx="2" fill="#24407C" /><circle cx={x + 11} cy="30" r="17" fill="#2B4E93" /><circle cx={x + 22} cy="38" r="11" fill="#335BA8" /></g>);

function Wheel({ x }) {
  return (
    <g transform={`translate(${x} 142)`}>
      <circle r="21" fill="#0A1430" /><circle r="12" fill="#CBD5E1" />
      <g className="scene-wheel"><path d="M-9 0H9M0 -9V9" stroke="#64748B" strokeWidth="3" strokeLinecap="round" /></g>
      <circle r="4" fill="#0B1739" />
    </g>
  );
}

// The road at dusk. Flat layers that only slide, so the browser moves them without painting again. label: for a screen reader; without it the scene is decoration.
export function RoadScene({ label, className = '', children }) {
  const [ref, on] = useOnScreen();
  const id = useId();
  return (
    <div ref={ref} className={`scene ${on ? '' : 'scene-paused'} ${className}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <span className="scene-stars" /><span className="scene-sun" />
      <svg className="scene-layer scene-far" viewBox="0 0 1200 140" preserveAspectRatio="none" aria-hidden="true"><g id={`${id}t`}><Town /></g><use href={`#${id}t`} x="600" /></svg>
      <svg className="scene-layer scene-near" viewBox="0 0 1200 64" preserveAspectRatio="none" aria-hidden="true"><g id={`${id}w`}><Trees /></g><use href={`#${id}w`} x="600" /></svg>
      <div className="scene-road"><span className="scene-dashes" /></div>
      {children}
    </div>
  );
}

export default function BusScene({ className = '' }) {
  return (
    <RoadScene label={`A ${BRAND} bus on the road in the evening`} className={className}>
      <svg className="scene-bus" viewBox="0 0 380 170" aria-hidden="true">
        <defs>
          <linearGradient id="bus-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#E4EAF5" /></linearGradient>
          <linearGradient id="bus-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9CC2FF" /><stop offset="1" stopColor="#3E63B0" /></linearGradient>
          <linearGradient id="bus-light" x1="0" x2="1"><stop offset="0" stopColor="#FFE3B8" stopOpacity=".75" /><stop offset="1" stopColor="#FFE3B8" stopOpacity="0" /></linearGradient>
        </defs>
        <ellipse cx="172" cy="163" rx="160" ry="6" fill="#050B1D" opacity=".55" />
        <g className="scene-body">
          <path d="M336 112 380 100V152L336 132Z" fill="url(#bus-light)" />
          <path d="M20 30C20 18 28 10 40 10H290C314 10 326 20 332 42L340 84V130C340 137 335 142 328 142H32C25 142 20 137 20 130Z" fill="url(#bus-body)" />
          <path d="M20 96H340V118H20Z" fill="#FF8438" /><path d="M20 118H340V124H20Z" fill="#0B1739" />
          <path d="M36 30H262V80H36Z" fill="url(#bus-glass)" />
          <path d="M81 30V80M126 30V80M171 30V80M216 30V80" stroke="#E4EAF5" strokeWidth="5" />
          <path d="M44 36 66 36 50 74 44 74Z" fill="#fff" opacity=".28" />
          <path d="M276 30H304C313 30 317 35 319 43L327 84H276Z" fill="url(#bus-glass)" /><path d="M276 30V138" stroke="#CBD5E1" strokeWidth="2.5" />
          <rect x="328" y="100" width="12" height="12" rx="4" fill="#FFF2D8" /><rect x="18" y="100" width="7" height="14" rx="3" fill="#DC2626" />
          <text x="40" y="113" fontSize="15" fontWeight="800" fill="#0B1739" fontFamily="'Bricolage Grotesque Variable', sans-serif">{BRAND}</text>
          <path d="M60 4H240V12H60Z" fill="#CBD5E1" />
        </g>
        <Wheel x={86} /><Wheel x={270} />
      </svg>
    </RoadScene>
  );
}
