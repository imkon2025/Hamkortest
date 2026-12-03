import React from 'react';

export const BRAND_LOGO_PATH = '/assets/aistudio/c6f745b1-a50e-684b-ca87-d6f5ae7f2a18_2a44306d.jpeg';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  onClick?: () => void;
}

export function BrandLogo({ size = 'md', showWordmark = true, onClick }: BrandLogoProps) {
  const imgSize = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span className="inline-flex items-center justify-center rounded-lg bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0">
        <img
          src={BRAND_LOGO_PATH}
          alt="HAMKOR.TEST"
          referrerPolicy="no-referrer"
          className={`${imgSize} object-contain rounded-md`}
        />
      </span>
      {showWordmark && (
        <span className={`font-display font-bold tracking-tight text-slate-900 dark:text-white ${textSize}`}>
          HAMKOR<span className="text-[#0943FF]">.TEST</span>
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0943FF] rounded-lg"
      >
        {content}
      </button>
    );
  }
  return content;
}
