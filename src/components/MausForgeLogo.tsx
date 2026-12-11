import React from 'react';

export const MausForgeLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <defs>
      <linearGradient id="mf-bg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1E1E2E" />
        <stop offset="100%" stopColor="#0E0E14" />
      </linearGradient>
      <linearGradient id="mf-glow" x1="18" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#A5B4FC" />
        <stop offset="100%" stopColor="#6366F1" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="58" height="58" rx="15" fill="url(#mf-bg)" stroke="rgba(129,140,248,0.35)" strokeWidth="2" />
    <path
      d="M32 14C34.2 23.2 40.8 29.8 50 32C40.8 34.2 34.2 40.8 32 50C29.8 40.8 23.2 34.2 14 32C23.2 29.8 29.8 23.2 32 14Z"
      fill="url(#mf-glow)"
    />
    <circle cx="32" cy="32" r="19" stroke="rgba(165,180,252,0.28)" strokeWidth="1.75" strokeDasharray="48 16" />
  </svg>
);
