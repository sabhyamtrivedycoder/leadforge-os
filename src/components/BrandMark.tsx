export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="24" height="24" rx="6" fill="#18181B" />
      <rect x="6" y="7" width="12" height="2.4" rx="1.2" fill="#FFFFFF" />
      <rect x="6" y="11" width="8.5" height="2.4" rx="1.2" fill="#D4D4D8" />
      <rect x="6" y="15" width="5" height="2.4" rx="1.2" fill="#93C5FD" />
    </svg>
  );
}

export function EmptyStateArt({ label }: { label?: string }) {
  return (
    <svg
      width="88"
      height="56"
      viewBox="0 0 88 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={label || "Empty workspace"}
      className="mx-auto"
    >
      <rect x="6" y="6" width="76" height="44" rx="6" fill="#FAFAF9" stroke="#E4E4E7" />
      <rect x="14" y="15" width="22" height="4" rx="2" fill="#D4D4D8" />
      <rect x="42" y="15" width="32" height="4" rx="2" fill="#E4E4E7" />
      <line x1="14" y1="26" x2="74" y2="26" stroke="#ECECE9" />
      <rect x="14" y="32" width="16" height="4" rx="2" fill="#E4E4E7" />
      <rect x="36" y="32" width="24" height="4" rx="2" fill="#F4F4F5" />
      <circle cx="69" cy="34" r="3" fill="#BFDBFE" />
      <rect x="14" y="40" width="28" height="3" rx="1.5" fill="#F4F4F5" />
    </svg>
  );
}
