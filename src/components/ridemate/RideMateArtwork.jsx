export function HeroMobilityIllustration() {
  return (
    <svg viewBox="0 0 560 400" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-auto drop-shadow-2xl" role="img" aria-label="YatraSetu RideMate shared mobility illustration">
      <defs>
        <linearGradient id="rmRoad" x1="0" y1="260" x2="560" y2="380" gradientUnits="userSpaceOnUse">
          <stop stopColor="#142653" />
          <stop offset="1" stopColor="#08112B" />
        </linearGradient>
        <linearGradient id="rmGlow" x1="280" y1="20" x2="280" y2="260" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF6B2C" stopOpacity="0.22" />
          <stop offset="1" stopColor="#0B1739" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="290" cy="175" r="150" fill="url(#rmGlow)" />
      {/* Subtle City Skyline */}
      <rect x="45" y="135" width="38" height="125" rx="4" fill="#142653" opacity="0.7" />
      <rect x="92" y="105" width="46" height="155" rx="4" fill="#1A3066" opacity="0.75" />
      <rect x="148" y="150" width="34" height="110" rx="4" fill="#142653" opacity="0.65" />
      <rect x="370" y="120" width="44" height="140" rx="4" fill="#1A3066" opacity="0.75" />
      <rect x="424" y="145" width="52" height="115" rx="4" fill="#142653" opacity="0.7" />
      {/* Route Arc & Pins */}
      <path d="M110 115 C190 45, 340 45, 430 110" stroke="#FF9158" strokeWidth="3" strokeDasharray="7 7" strokeLinecap="round" />
      <circle cx="110" cy="115" r="9" fill="#FF6B2C" />
      <circle cx="110" cy="115" r="4" fill="#FFFFFF" />
      <circle cx="430" cy="110" r="9" fill="#12B76A" />
      <circle cx="430" cy="110" r="4" fill="#FFFFFF" />
      {/* Curved Road */}
      <path d="M20 330 Q280 245 540 330 L540 375 Q280 295 20 375 Z" fill="url(#rmRoad)" stroke="#243B73" strokeWidth="2" />
      <path d="M40 352 Q280 272 520 352" stroke="#FF9158" strokeWidth="2.5" strokeDasharray="12 10" opacity="0.85" />
      {/* Modern Car */}
      <g transform="translate(275, 225)">
        <ellipse cx="95" cy="88" rx="88" ry="11" fill="#050B1C" opacity="0.55" />
        <path d="M22 52 L46 22 Q52 16 64 16 L124 16 Q136 16 144 26 L165 52 L176 56 Q184 58 184 68 L184 78 Q184 84 176 84 L16 84 Q8 84 8 76 L8 60 Q8 54 22 52 Z" fill="#FFFFFF" />
        <path d="M52 24 L122 24 L140 48 L36 48 Z" fill="#142653" />
        <rect x="86" y="24" width="6" height="24" fill="#FFFFFF" />
        <circle cx="46" cy="84" r="15" fill="#101828" />
        <circle cx="46" cy="84" r="7" fill="#CBD5E1" />
        <circle cx="144" cy="84" r="15" fill="#101828" />
        <circle cx="144" cy="84" r="7" fill="#CBD5E1" />
        <rect x="168" y="60" width="12" height="6" rx="3" fill="#FF6B2C" />
      </g>
      {/* Motorcycle + Helmeted Rider */}
      <g transform="translate(115, 238)">
        <ellipse cx="55" cy="75" rx="50" ry="9" fill="#050B1C" opacity="0.5" />
        <circle cx="24" cy="60" r="14" fill="#101828" />
        <circle cx="24" cy="60" r="6" fill="#94A3B8" />
        <circle cx="88" cy="60" r="14" fill="#101828" />
        <circle cx="88" cy="60" r="6" fill="#94A3B8" />
        <path d="M24 60 L44 36 L74 38 L88 60" stroke="#FF6B2C" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M36 38 Q56 26 74 36 L68 48 L38 48 Z" fill="#FF6B2C" />
        {/* Helmeted Rider */}
        <circle cx="54" cy="14" r="10" fill="#FFFFFF" />
        <path d="M56 11 H64 V17 H56 Z" fill="#142653" />
        <path d="M48 24 L62 24 L66 40 L46 40 Z" fill="#FF9158" />
      </g>
      {/* Passenger with Backpack */}
      <g transform="translate(55, 244)">
        <circle cx="16" cy="14" r="8" fill="#FDE68A" />
        <rect x="8" y="24" width="16" height="24" rx="5" fill="#12B76A" />
        <rect x="2" y="26" width="7" height="16" rx="3" fill="#0B1739" />
        <line x1="12" y1="48" x2="12" y2="66" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
        <line x1="20" y1="48" x2="20" y2="66" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function VehicleCardArtwork({ type }) {
  const isElectric = type === 'electric_motorcycle' || type === 'electric_scooter' || type === 'electric_car';
  const accent = isElectric ? '#12B76A' : '#FF6B2C';
  if (type === 'motorcycle' || type === 'electric_motorcycle') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className="h-24 w-auto" aria-hidden="true">
        <ellipse cx="90" cy="86" rx="64" ry="8" fill="#E2E8F0" />
        <circle cx="48" cy="68" r="16" stroke="#101828" strokeWidth="6" fill="#FFFFFF" />
        <circle cx="132" cy="68" r="16" stroke="#101828" strokeWidth="6" fill="#FFFFFF" />
        <path d="M48 68 L74 40 L114 42 L132 68" stroke={accent} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M68 42 Q90 28 112 40 L104 52 L70 52 Z" fill="#0B1739" />
      </svg>
    );
  }
  if (type === 'scooter' || type === 'electric_scooter') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className="h-24 w-auto" aria-hidden="true">
        <ellipse cx="90" cy="86" rx="60" ry="8" fill="#E2E8F0" />
        <circle cx="52" cy="70" r="13" stroke="#101828" strokeWidth="5" fill="#FFFFFF" />
        <circle cx="128" cy="70" r="13" stroke="#101828" strokeWidth="5" fill="#FFFFFF" />
        <path d="M46 58 Q70 56 84 68 L114 68 L118 34 L128 34" stroke="#142653" strokeWidth="6" strokeLinecap="round" />
        <path d="M46 48 Q70 46 82 58 L50 58 Z" fill={accent} />
      </svg>
    );
  }
  if (type === 'suv' || type === 'muv') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className="h-24 w-auto" aria-hidden="true">
        <ellipse cx="90" cy="86" rx="76" ry="8" fill="#E2E8F0" />
        <path d="M20 56 L36 22 Q42 18 56 18 L124 18 Q134 18 142 30 L158 56 L164 60 L164 72 L16 72 L16 60 Z" fill="#142653" />
        <path d="M44 26 L122 26 L136 48 L32 48 Z" fill="#E2E8F0" />
        <circle cx="48" cy="72" r="13" fill="#101828" />
        <circle cx="48" cy="72" r="5" fill="#FFFFFF" />
        <circle cx="132" cy="72" r="13" fill="#101828" />
        <circle cx="132" cy="72" r="5" fill="#FFFFFF" />
        <rect x="148" y="58" width="12" height="5" rx="2" fill={accent} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 100" fill="none" className="h-24 w-auto" aria-hidden="true">
      <ellipse cx="90" cy="86" rx="74" ry="8" fill="#E2E8F0" />
      <path d="M26 56 L46 30 Q52 24 64 24 L114 24 Q126 24 134 32 L152 56 L160 60 L160 72 L20 72 L20 60 Z" fill="#0B1739" />
      <path d="M52 32 L112 32 L128 52 L38 52 Z" fill="#E2E8F0" />
      <circle cx="50" cy="72" r="12" fill="#101828" />
      <circle cx="50" cy="72" r="5" fill="#FFFFFF" />
      <circle cx="130" cy="72" r="12" fill="#101828" />
      <circle cx="130" cy="72" r="5" fill="#FFFFFF" />
      <rect x="146" y="58" width="10" height="5" rx="2" fill={accent} />
    </svg>
  );
}
