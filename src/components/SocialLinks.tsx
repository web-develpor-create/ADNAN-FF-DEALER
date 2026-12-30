import { SOCIAL_LINKS } from '@/lib/social';

/**
 * Official social media icon row. Every link opens safely in a new tab.
 * `size` controls the icon box; `tone` switches between footer (larger,
 * brand-colored hover) and sidebar (compact) presentations.
 */
export default function SocialLinks({
  size = 'md',
  className = ''
}: {
  size?: 'sm' | 'md';
  className?: string;
}) {
  const box = size === 'sm' ? 'h-9 w-9' : 'h-10 w-10';
  const icon = size === 'sm' ? 15 : 17;

  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${className}`}>
      {SOCIAL_LINKS.map((s) => (
        <a
          key={s.name}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Follow us on ${s.name} (opens in a new tab)`}
          title={`${s.name} — opens in a new tab`}
          className={`${box} group flex items-center justify-center rounded-xl border border-line bg-surface text-slate-500 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:text-brand-600 hover:shadow-md`}
        >
          <svg
            width={icon}
            height={icon}
            viewBox="0 0 24 24"
            fill="currentColor"
            role="img"
            aria-hidden="true"
          >
            <path d={s.path} />
          </svg>
        </a>
      ))}
    </div>
  );
}
