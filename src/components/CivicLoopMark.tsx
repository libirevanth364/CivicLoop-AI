import React from 'react';

export const CivicLoopMark: React.FC<{ size?: number }> = ({ size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
  <path d="M18.8 8.3A7.7 7.7 0 0 0 5.2 8L3.8 9.4M5.2 15.7A7.7 7.7 0 0 0 18.8 16l1.4-1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  <path d="M3.8 6.8v2.6h2.6M20.2 17.2v-2.6h-2.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  <circle cx="12" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.8" />
</svg>;
