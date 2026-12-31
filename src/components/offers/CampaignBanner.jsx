import { Link, useLocation } from 'react-router-dom';
import { useAgencySettings } from '../../hooks/useAgencySettings';
import { campaignPicture, offerDay } from '../../utils/offers';

const LOOK = {
  new_year: 'from-[#0B1739] via-[#1E2A66] to-[#5B2A86]', holi: 'from-[#7A1F6B] via-[#B0305C] to-[#C2410C]', diwali: 'from-[#3B0F2E] via-[#6B1D2A] to-[#A8480F]',
  independence: 'from-[#8A3A08] via-[#0B1739] to-[#0F5132]', student: 'from-[#0B1739] via-[#15407A] to-[#0E7490]', weekend: 'from-[#0B1739] via-[#1E3A8A] to-[#C2410C]',
  summer: 'from-[#0C4A6E] via-[#0E7490] to-[#B45309]', custom: 'from-[#0B1739] via-[#142650] to-[#2A3C6B]',
};
const rays = (x, y, r, n, color, key) => (
  <g key={key} transform={`translate(${x} ${y})`} stroke={color} strokeWidth="3" strokeLinecap="round" className="spark">
    {Array.from({ length: n }, (_, i) => { const a = (i * 2 * Math.PI) / n; return <line key={i} x1={Math.cos(a) * r * 0.45} y1={Math.sin(a) * r * 0.45} x2={Math.cos(a) * r} y2={Math.sin(a) * r} />; })}
  </g>
);
const lamp = (x, s) => (
  <g key={x} transform={`translate(${x} 150) scale(${s})`}>
    <path d="M0-46c12 14 16 22 16 30a16 16 0 0 1-32 0c0-8 4-16 16-30Z" fill="#FFC27A" className="spark" /><path d="M-44 0h88c-4 26-22 38-44 38S-40 26-44 0Z" fill="#FF8438" />
  </g>
);
// Small drawings instead of heavy pictures. They stay behind the text and mean nothing by themselves.
const ART = {
  new_year: <>{rays(90, 70, 46, 12, '#FF9A5C', 1)}{rays(215, 48, 34, 10, '#FFE3B8', 2)}{rays(165, 145, 30, 10, '#C4B5FD', 3)}<path d="M20 200c60-46 170-46 240 0" stroke="#fff" strokeOpacity=".35" strokeWidth="3" fill="none" strokeDasharray="2 12" strokeLinecap="round" /></>,
  holi: <>{[[70, 70, 34, '#FDE047'], [170, 50, 26, '#67E8F9'], [220, 130, 40, '#86EFAC'], [110, 150, 30, '#F9A8D4'], [160, 105, 14, '#fff']].map(([x, y, r, c]) => <circle key={x} cx={x} cy={y} r={r} fill={c} fillOpacity=".55" />)}</>,
  diwali: <>{lamp(70, 0.8)}{lamp(150, 1.1)}{lamp(230, 0.8)}</>,
  independence: <><path d="M20 80c50-30 90 30 140 0s80-20 100-8v28c-20-12-50-22-100 8s-90-30-140 0Z" fill="#FF9A5C" /><path d="M20 108c50-30 90 30 140 0s80-20 100-8v28c-20-12-50-22-100 8s-90-30-140 0Z" fill="#fff" fillOpacity=".9" /><path d="M20 136c50-30 90 30 140 0s80-20 100-8v28c-20-12-50-22-100 8s-90-30-140 0Z" fill="#4ADE80" /></>,
  student: <><path d="M150 50 50 92l100 42 100-42Z" fill="#fff" fillOpacity=".85" /><path d="M95 118v38c30 20 80 20 110 0v-38l-55 23Z" fill="#FF9A5C" /><path d="M250 92v46" stroke="#FFE3B8" strokeWidth="5" strokeLinecap="round" /></>,
  weekend: <><circle cx="200" cy="80" r="36" fill="#FF9A5C" /><path d="m20 190 70-90 45 55 40-45 85 80Z" fill="#fff" fillOpacity=".22" /><path d="m20 190 50-55 60 55Z" fill="#fff" fillOpacity=".3" /></>,
  summer: <>{rays(190, 80, 62, 14, '#FFC27A', 1)}<circle cx="190" cy="80" r="26" fill="#FF9A5C" /><path d="M10 170q25-18 50 0t50 0 50 0 50 0 50 0v40H10Z" fill="#fff" fillOpacity=".25" /></>,
  custom: <><path d="M30 170C90 60 190 60 250 170" stroke="#FF9A5C" strokeWidth="4" fill="none" strokeDasharray="1 12" strokeLinecap="round" /><circle cx="30" cy="170" r="9" fill="#fff" /><circle cx="250" cy="170" r="9" fill="#FF9A5C" /></>,
};

export function CampaignCard({ campaign: c, preview = false, className = '' }) {
  const wide = campaignPicture(c.image_wide); const phone = campaignPicture(c.image_phone) ?? wide;
  const here = useLocation().pathname === c.link; // no button to the page one is on
  const Title = preview ? 'p' : 'h2';
  return (
    <article className={`on-dark relative isolate flex min-h-[190px] flex-col justify-end overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-card sm:min-h-[210px] sm:p-8 ${LOOK[c.theme] ?? LOOK.custom} ${className}`}>
      {wide || phone ? (
        <picture className="absolute inset-0 -z-10"><source media="(max-width: 639px)" srcSet={phone} /><img src={wide ?? phone} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /><span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/10" /></picture>
      ) : <svg viewBox="0 0 280 210" aria-hidden="true" className="campaign-art absolute -right-8 top-0 max-sm:opacity-40 -z-10 h-full max-h-[210px] w-auto sm:right-6">{ART[c.theme] ?? ART.custom}</svg>}
      <Title className="max-w-xl font-display text-2xl font-bold leading-tight sm:text-4xl">{c.title}</Title>
      {c.subtitle ? <p className="mt-2 max-w-lg text-base text-white/90 sm:text-lg">{c.subtitle}</p> : null}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        {preview ? <span className="btn-glow min-h-[44px] px-5 py-2">{c.button}</span> : here ? null : <Link to={c.link} className="btn-glow min-h-[44px] px-5 py-2">{c.button}</Link>}
        {c.code ? <span className="rounded-lg border border-dashed border-white/60 px-3 py-2 font-mono text-sm font-bold tracking-wider">{c.code}</span> : null}
        {c.code && c.ends_at ? <span className="text-sm text-white/85">Until {offerDay(c.ends_at)}</span> : null}
      </div>
    </article>
  );
}

// The first running campaign for this place. Nothing is shown when none runs.
export default function CampaignBanner({ service, className }) {
  const { settings } = useAgencySettings();
  const list = (settings?.campaigns ?? []).filter((c) => new Date(c.ends_at) > new Date() && (!service || c.services.includes(service)));
  if (!list.length) return null;
  return <div className={className}><div className={list.length > 1 ? 'rm-scroll -mx-4 flex snap-x gap-4 overflow-x-auto px-4 sm:mx-0 sm:px-0' : ''}>{list.map((c) => <CampaignCard key={c.id} campaign={c} className={list.length > 1 ? 'w-[86%] shrink-0 snap-center lg:w-[70%]' : ''} />)}</div></div>;
}
