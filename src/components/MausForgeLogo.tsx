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
    <rect
      x="3"
      y="3"
      width="58"
      height="58"
      rx="15"
      fill="#0A0A0A"
      stroke="rgba(255,255,255,0.22)"
      strokeWidth="2"
    />
    <path
      d="M32 14C34.2 23.2 40.8 29.8 50 32C40.8 34.2 34.2 40.8 32 50C29.8 40.8 23.2 34.2 14 32C23.2 29.8 29.8 23.2 32 14Z"
      fill="#FFFFFF"
    />
    <circle
      cx="32"
      cy="32"
      r="19"
      stroke="rgba(255,255,255,0.28)"
      strokeWidth="1.75"
      strokeDasharray="48 16"
    />
  </svg>
);
