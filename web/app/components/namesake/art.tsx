import { cn } from "cn";

export function DesertHorizon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 200"
      preserveAspectRatio="xMidYMax slice"
      className={cn("pointer-events-none", className)}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="720" cy="104" r="46" fill="var(--sun)" opacity="0.55" />
      <path
        d="M0 132H190l55-44h100l50 48 170 10 190-8h150l60-32h80l50 36 105-4V200H0Z"
        fill="var(--dune-far)"
      />
      <path
        d="M0 170c190-46 360-30 520-4s330 20 470-16c90-22 160-14 210 0v50H0Z"
        fill="var(--dune-near)"
      />
    </svg>
  );
}

export function Nameplate({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 120"
      className={cn("pointer-events-none", className)}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="152" cy="34" r="14" fill="var(--sun)" opacity="0.6" />
      <path
        d="M0 98c40-18 78-14 112-2s60 6 88-8v32H0Z"
        fill="var(--dune-far)"
      />
      <path
        d="M68 78v26M132 78v26"
        stroke="var(--input)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect
        x="48"
        y="40"
        width="104"
        height="40"
        rx="6"
        fill="var(--card)"
        stroke="var(--input)"
        strokeWidth="2"
      />
      <path
        d="M66 55h68"
        stroke="var(--foreground)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.75"
      />
      <path
        d="M80 67h40"
        stroke="var(--input)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M0 108c50-8 100 2 200-6v18H0Z" fill="var(--dune-near)" />
    </svg>
  );
}
