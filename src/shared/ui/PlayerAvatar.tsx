'use client';

import type { CSSProperties } from 'react';

type Props = {
  initials: string;
  avatarUrl?: string | null;
  className: string;
  style?: CSSProperties;
};

export default function PlayerAvatar({ initials, avatarUrl, className, style }: Props) {
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-mulberry/40 bg-[#F9BDAF] font-eastman-bold text-mulberry shadow-[0_0_0_1px_#54086F,0_6px_16px_-8px_rgba(84,8,111,0.22)] ${className}`}
      style={style}
    >
      {initials}
      {avatarUrl && (
        <img
          key={avatarUrl}
          src={avatarUrl}
          alt=""
          className="absolute inset-0 h-full w-full bg-white object-cover opacity-0"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            event.currentTarget.style.opacity = '1';
          }}
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      )}
    </span>
  );
}
