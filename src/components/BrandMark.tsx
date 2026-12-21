export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" className="fill-[#0f4c5c] dark:fill-[#276d7f]" />
      <path
        d="M32 13L48 19.5V32.5C48 42.6 41.2 49.9 32 53.5C22.8 49.9 16 42.6 16 32.5V19.5L32 13Z"
        className="fill-[#176174] stroke-[#f4f6f5] dark:fill-[#1d4e5b]"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M25.5 32.8L30.2 37.5L39.2 27.5"
        stroke="#f4f6f5"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
