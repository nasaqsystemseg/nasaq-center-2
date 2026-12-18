import markTile from '@/assets/logo-mark.png';
import markCutout from '@/assets/logo-mark-transparent.png';

/**
 * NASAQ brand mark from the owner's artwork.
 *
 * Light surfaces use the cut-out mark (blue gradient, no background). Dark
 * surfaces use the tile (white mark on the blue gradient) because the blue
 * cut-out has too little contrast on a dark panel.
 *
 * - `mark`    the mark alone, sized by `className`
 * - `compact` the mark alone at menu width (sidebar collapsed, print cards)
 * - `full`    the mark + the wordmark «نسق سنتر»
 */
function Mark({ className, alt }: { className: string; alt: string }) {
  return (
    <>
      <img src={markCutout} alt={alt} draggable={false} className={`object-contain dark:hidden ${className}`} />
      <img src={markTile} alt={alt} draggable={false} className={`hidden rounded-[22%] object-cover dark:block ${className}`} />
    </>
  );
}

export function Logo({
  variant = 'full',
  size = 'md',
  className = '',
}: {
  variant?: 'full' | 'compact' | 'mark';
  size?: 'md' | 'lg';
  className?: string;
}) {
  if (variant === 'mark') {
    return <Mark alt="نسق سنتر" className={className || 'h-10 w-10'} />;
  }
  if (variant === 'compact') {
    return <Mark alt="نسق سنتر" className={className || 'h-11 w-11'} />;
  }
  const large = size === 'lg';
  return (
    <div className={`flex items-center justify-center gap-2.5 ${className}`} dir="rtl">
      <Mark
        alt=""
        className={`shrink-0 ${large ? 'h-[74px] w-[74px]' : 'h-[52px] w-[52px]'}`}
      />
      <span className="flex flex-col items-start leading-none">
        <span className={`font-extrabold text-primary-800 ${large ? 'text-[30px]' : 'text-[19px]'}`}>نسق سنتر</span>
        <span
          className={`mt-1.5 font-semibold tracking-[0.24em] text-ink-muted ${large ? 'text-[11px]' : 'text-[8px]'}`}
          dir="ltr"
        >
          NASAQ CENTER
        </span>
      </span>
    </div>
  );
}
