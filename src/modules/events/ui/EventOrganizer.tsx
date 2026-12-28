import Link from 'next/link';
import type { EventCreator } from '@modules/events/model/types';
import { profileInitials } from '@shared/lib/playerAvatar';
import { buildPublicPlayerPath } from '@shared/lib/publicProfilePaths';
import PlayerAvatar from '@shared/ui/PlayerAvatar';

type Props = {
  creator?: EventCreator | null;
  fallbackName?: string;
  labelClassName?: string;
};

export default function EventOrganizer({ creator, fallbackName, labelClassName = '' }: Props) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-mulberry">
      <span className={`pointer-events-auto cursor-text ${labelClassName}`}>Organiza:</span>
      <EventCreatorLink creator={creator} fallbackName={fallbackName} />
    </span>
  );
}

function EventCreatorLink({ creator, fallbackName }: Props) {
  const username = (creator?.username || fallbackName || '').trim().replace(/^@+/, '') || 'Peloteras';
  const content = (
    <>
      <PlayerAvatar
        initials={profileInitials(username)}
        avatarUrl={creator?.avatarUrl}
        className="h-6 w-6 text-[10px] leading-none"
      />
      <span className="truncate">{username}</span>
    </>
  );
  const base = 'inline-flex min-w-0 items-center gap-2 py-1';

  if (!creator?.username) return <span className={base}>{content}</span>;

  return (
    <Link
      href={buildPublicPlayerPath(username)}
      prefetch={false}
      className={`${base} cursor-ball-action pointer-events-auto origin-left rounded-full pr-1 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:focus-visible:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
    >
      <span className="sr-only">Ver perfil de </span>
      {content}
    </Link>
  );
}
