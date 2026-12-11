import React from 'react';

export const MausForgeLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => (
  <img
    src="/mausforge-logo.png"
    alt="MausForge"
    width={size}
    height={size}
    style={{ width: size, height: size }}
    className={`shrink-0 rounded-[22%] object-cover select-none ${className}`}
    draggable={false}
  />
);
