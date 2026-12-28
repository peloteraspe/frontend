import Link from 'next/link';
import type { HeroVerifiedPlayer } from '@modules/home/model/heroVerifiedPlayer';
import { buildPublicPlayerPath } from '@shared/lib/publicProfilePaths';

export default function HeroPlayerAvatar({
  player,
  inner = false,
}: {
  player: HeroVerifiedPlayer;
  inner?: boolean;
}) {
  const size = inner ? 'clamp(18px, 5.5cqw, 26px)' : 'clamp(21px, 6.5cqw, 30px)';

  return (
    <Link
      href={buildPublicPlayerPath(player.profileHandle)}
      prefetch={false}
      aria-label={`Ver perfil de @${player.profileHandle}`}
      className="group cursor-ball-action relative block rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span
        className="relative flex items-center justify-center overflow-hidden rounded-full border border-mulberry/40 bg-[#F9BDAF] font-eastman-bold text-mulberry shadow-[0_0_0_1px_#54086F,0_6px_16px_-8px_rgba(84,8,111,0.22)] transition-transform duration-200 group-hover:scale-110 group-focus-visible:scale-110"
        style={{ width: size, height: size, fontSize: 'clamp(8px, 2.3cqw, 11px)' }}
      >
        {player.initials}
        {player.avatarUrl && (
          <img
            key={player.avatarUrl}
            src={player.avatarUrl}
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
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[calc(100%+10px)] left-1/2 z-30 w-max min-w-[8.5rem] max-w-[11rem] -translate-x-1/2 translate-y-1 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-left opacity-0 shadow-[0_12px_30px_rgba(15,23,42,0.16)] backdrop-blur-sm transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
      >
        <span className="block truncate text-xs font-semibold leading-4 text-slate-900">
          @{player.profileHandle}
        </span>
        <span className="mt-1.5 block border-t border-slate-100 pt-1.5 text-[10px] font-semibold text-mulberry">
          Abrir perfil <span aria-hidden="true">→</span>
        </span>
        <span
          className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border-b border-r border-slate-200 bg-white"
          aria-hidden="true"
        />
      </span>
    </Link>
  );
}
