import { useState } from 'react';

export const SCHOOL_CREST_URL = '/src/assets/images/school_crest_logo_1797088186022.jpg';

export function SchoolCrest({
  size = 40,
  schoolName = 'Harmony Academy',
  className = '',
}: {
  size?: number;
  schoolName?: string;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-lg bg-[#0F294A] text-amber-300 border border-amber-400/30 shrink-0 ${className}`}
        aria-label={`${schoolName} crest`}
      >
        <svg viewBox="0 0 36 36" className="w-3/4 h-3/4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M18 4L6 9v9c0 7.5 5.1 13.4 12 15 6.9-1.6 12-7.5 12-15V9L18 4z" />
          <path d="M12 15h12M12 20h12M18 11v13" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={SCHOOL_CREST_URL}
      alt={`${schoolName} Official Crest`}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      style={{ width: size, height: size }}
      className={`rounded-lg object-cover border border-slate-200 bg-white shrink-0 ${className}`}
    />
  );
}
