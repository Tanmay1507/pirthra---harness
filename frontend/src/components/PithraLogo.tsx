interface PithraLogoProps {
  className?: string;
  title?: string;
}

export function PithraLogo({ className = 'w-6 h-4', title }: PithraLogoProps) {
  return (
    <svg
      viewBox="0 0 64 38"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect x="0" y="0" width="64" height="9" fill="#A1A1A9" />
      <rect
        x="10.5"
        y="14.5"
        width="43"
        height="9"
        className="fill-zinc-900 dark:fill-[#F3F5F4]"
      />
      <rect x="21.5" y="29" width="21" height="9" fill="#4BDC7D" />
    </svg>
  );
}
