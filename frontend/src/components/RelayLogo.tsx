"use client";

export default function RelayLogo({
  size = 28,
  showWordmark = true,
  className = "",
}: {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-label="RELAY logo"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="8"
          fill="#18181b"
          stroke="#3f3f46"
          strokeWidth="1.2"
        />
        {/* Signal relay arcs */}
        <path
          d="M9.5 21.5C9.5 14.8726 14.8726 9.5 21.5 9.5"
          stroke="#fafafa"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M14 21.5C14 17.3579 17.3579 14 21.5 14"
          stroke="#a1a1aa"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        {/* Connected origin & destination nodes */}
        <circle cx="9.5" cy="21.5" r="2.1" fill="#fafafa" />
        <circle cx="21.5" cy="9.5" r="2.1" fill="#34d399" />
        <circle cx="21.5" cy="21.5" r="1.8" fill="#fafafa" />
      </svg>
      {showWordmark && (
        <span className="font-display font-semibold tracking-tight text-sm text-white">
          RELAY
        </span>
      )}
    </span>
  );
}
