import Link from 'next/link';

export const SITE_NAME = 'ADNAN FF DEALER';
export const SITE_TAGLINE = 'Free Fire ID Marketplace';

const MARK_SIZES = {
  sm: { box: 'h-9 w-9 rounded-xl text-sm', shadow: 'shadow-md' },
  md: { box: 'h-12 w-12 rounded-2xl text-lg', shadow: 'shadow-md' },
  lg: { box: 'h-14 w-14 rounded-2xl text-xl', shadow: 'shadow-lg' }
} as const;

/**
 * The ADNAN FF DEALER brand mark — glowing gradient badge with the AF
 * monogram topped by a golden crown (reference brand lock-up).
 * Single source of truth for the logo everywhere (nav, footer, auth pages).
 */
export function LogoMark({
  size = 'sm',
  className = ''
}: {
  size?: keyof typeof MARK_SIZES;
  className?: string;
}) {
  const s = MARK_SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center bg-gradient-to-br from-brand-500 to-brand-800 font-black text-white ${s.box} ${s.shadow} ${className}`}
    >
      <svg
        className="absolute -top-2.5 left-1/2 -translate-x-1/2 drop-shadow-[0_0_6px_rgba(250,204,21,0.75)]"
        width="18"
        height="12"
        viewBox="0 0 24 16"
        fill="rgb(250 204 21)"
        stroke="rgb(161 98 7)"
        strokeWidth="0.8"
        strokeLinejoin="round"
      >
        <path d="M2 13 4 5l4.5 3.5L12 2l3.5 6.5L20 5l2 8Z" />
      </svg>
      AF
    </span>
  );
}

/**
 * Full lock-up: mark + wordmark + optional tagline.
 * Responsive by default — pass `taglineClassName` to control tagline
 * visibility (e.g. `hidden sm:block` keeps the navbar compact on phones).
 */
export function Logo({
  href,
  siteName = SITE_NAME,
  tagline,
  taglineClassName,
  size = 'sm',
  wordmarkClassName = 'text-[15px]',
  className = 'gap-2.5'
}: {
  href?: string;
  siteName?: string;
  tagline?: string;
  taglineClassName?: string;
  size?: keyof typeof MARK_SIZES;
  wordmarkClassName?: string;
  className?: string;
}) {
  const body = (
    <>
      <LogoMark size={size} />
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={`truncate font-extrabold tracking-tight text-slate-900 whitespace-nowrap ${wordmarkClassName}`}
        >
          {siteName}
        </span>
        {tagline && (
          <span
            className={`mt-1 text-[10px] font-medium uppercase tracking-widest text-brand-600 whitespace-nowrap ${taglineClassName ?? ''}`}
          >
            {tagline}
          </span>
        )}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={`flex items-center ${className}`} aria-label={`${siteName} — home`}>
        {body}
      </Link>
    );
  }
  return <div className={`flex items-center ${className}`}>{body}</div>;
}
