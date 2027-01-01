// A small drawing of the vehicle type, not a photo of the vehicle.
export function VehicleCardArtwork({ type, className = 'h-24 w-auto' }) {
  const isElectric = type === 'electric_motorcycle' || type === 'electric_scooter' || type === 'electric_car';
  const accent = isElectric ? '#12B76A' : '#FF6B2C';
  if (type === 'motorcycle' || type === 'electric_motorcycle') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className={className} aria-hidden="true">
        <ellipse cx="90" cy="86" rx="64" ry="8" fill="#E4E7EC" />
        <circle cx="48" cy="68" r="16" stroke="#101828" strokeWidth="6" fill="#FFFFFF" />
        <circle cx="132" cy="68" r="16" stroke="#101828" strokeWidth="6" fill="#FFFFFF" />
        <path d="M48 68 L74 40 L114 42 L132 68" stroke={accent} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M68 42 Q90 28 112 40 L104 52 L70 52 Z" fill="#101D3D" />
      </svg>
    );
  }
  if (type === 'scooter' || type === 'electric_scooter') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className={className} aria-hidden="true">
        <ellipse cx="90" cy="86" rx="60" ry="8" fill="#E4E7EC" />
        <circle cx="52" cy="70" r="13" stroke="#101828" strokeWidth="5" fill="#FFFFFF" />
        <circle cx="128" cy="70" r="13" stroke="#101828" strokeWidth="5" fill="#FFFFFF" />
        <path d="M46 58 Q70 56 84 68 L114 68 L118 34 L128 34" stroke="#142653" strokeWidth="6" strokeLinecap="round" />
        <path d="M46 48 Q70 46 82 58 L50 58 Z" fill={accent} />
      </svg>
    );
  }
  if (type === 'suv' || type === 'muv') {
    return (
      <svg viewBox="0 0 180 100" fill="none" className={className} aria-hidden="true">
        <ellipse cx="90" cy="86" rx="76" ry="8" fill="#E4E7EC" />
        <path d="M20 56 L36 22 Q42 18 56 18 L124 18 Q134 18 142 30 L158 56 L164 60 L164 72 L16 72 L16 60 Z" fill="#142653" />
        <path d="M44 26 L122 26 L136 48 L32 48 Z" fill="#E4E7EC" />
        <circle cx="48" cy="72" r="13" fill="#101828" />
        <circle cx="48" cy="72" r="5" fill="#FFFFFF" />
        <circle cx="132" cy="72" r="13" fill="#101828" />
        <circle cx="132" cy="72" r="5" fill="#FFFFFF" />
        <rect x="148" y="58" width="12" height="5" rx="2" fill={accent} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 100" fill="none" className={className} aria-hidden="true">
      <ellipse cx="90" cy="86" rx="74" ry="8" fill="#E4E7EC" />
      <path d="M26 56 L46 30 Q52 24 64 24 L114 24 Q126 24 134 32 L152 56 L160 60 L160 72 L20 72 L20 60 Z" fill="#101D3D" />
      <path d="M52 32 L112 32 L128 52 L38 52 Z" fill="#E4E7EC" />
      <circle cx="50" cy="72" r="12" fill="#101828" />
      <circle cx="50" cy="72" r="5" fill="#FFFFFF" />
      <circle cx="130" cy="72" r="12" fill="#101828" />
      <circle cx="130" cy="72" r="5" fill="#FFFFFF" />
      <rect x="146" y="58" width="10" height="5" rx="2" fill={accent} />
    </svg>
  );
}
