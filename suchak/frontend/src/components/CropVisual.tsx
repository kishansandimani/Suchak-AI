import { useState } from 'react';
import { Sprout } from 'lucide-react';

interface CropVisualProps {
  slug: string;
  name: string;
  imageUrl?: string;
  sizeClass?: string;
}

export function CropVisual({ slug, name, imageUrl, sizeClass = 'w-14 h-14' }: CropVisualProps) {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      <div className={`${sizeClass} rounded-lg overflow-hidden border border-dark-outline-variant bg-dark-surface-container shrink-0`}>
        <img
          src={imageUrl}
          alt={`${name} agricultural commodity`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (slug === 'ragi') {
    return (
      <div
        className={`${sizeClass} rounded-lg border border-amber-400/30 bg-amber-950/35 flex items-center justify-center shrink-0`}
        aria-label={name}
      >
        <svg viewBox="0 0 48 48" className="w-8 h-8 text-amber-300" fill="none">
          <path d="M24 41V19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M24 20C18 16 14 11 14 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M24 20C30 16 34 11 34 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M24 20C21 13 20 8 22 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M24 20C27 13 28 8 26 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="14" cy="9" r="2" fill="currentColor" />
          <circle cx="34" cy="9" r="2" fill="currentColor" />
          <circle cx="22" cy="7" r="2" fill="currentColor" />
          <circle cx="26" cy="7" r="2" fill="currentColor" />
        </svg>
      </div>
    );
  }

  if (slug === 'arecanut') {
    return (
      <div
        className={`${sizeClass} rounded-lg border border-dark-primary/30 bg-dark-primary-container/15 flex items-center justify-center shrink-0`}
        aria-label={name}
      >
        <svg viewBox="0 0 48 48" className="w-8 h-8 text-dark-primary" fill="none">
          <ellipse cx="18" cy="24" rx="7" ry="10" stroke="currentColor" strokeWidth="2" fill="#2DD4BF" fillOpacity="0.18" />
          <ellipse cx="30" cy="25" rx="7" ry="10" stroke="currentColor" strokeWidth="2" fill="#7BD0FF" fillOpacity="0.22" />
          <path d="M18 14C20 9 25 8 29 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-lg border border-dark-outline-variant bg-dark-surface-container flex items-center justify-center shrink-0 text-dark-primary`}
      aria-label={name}
    >
      <Sprout className="w-6 h-6" />
    </div>
  );
}
