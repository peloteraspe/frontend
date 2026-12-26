import { ChartBarIcon, MapIcon, PencilSquareIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import type { PublicPlayerProfile } from '@modules/users/model/types';
import { buildPublicTeamPath } from '@shared/lib/publicProfilePaths';
import {
  PublicProfileEmpty,
  PublicProfileHeader,
  PublicProfileRow,
  PublicProfileSection,
} from '@shared/ui/public-profile/PublicProfile';

export default function PlayerPublicProfilePage({
  profile,
  canEdit,
}: {
  profile: PublicPlayerProfile;
  canEdit: boolean;
}) {
  return (
    <article className="site-shell max-w-7xl pt-7 pb-12 sm:pt-10 lg:pt-12">
      <PublicProfileHeader
        kind="player"
        name={`@${profile.username}`}
        avatarUrl={profile.avatar_url}
        since={profile.member_since}
        action={canEdit && (
          <Link
            href="/profile"
            className="touch-target inline-flex items-center justify-center gap-2 rounded-full border border-mulberry/25 px-4 text-sm font-semibold text-mulberry transition-colors hover:border-mulberry hover:bg-mulberry/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry focus-visible:ring-offset-2"
          >
            <PencilSquareIcon aria-hidden="true" className="h-4 w-4" />
            Editar perfil
          </Link>
        )}
      />

      <div className="mt-7 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.5fr)] lg:gap-7">
        <PublicProfileSection id="player-teams-title" title="Equipos" count={profile.teams.length}>
          {profile.teams.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {profile.teams.map((team) => (
                <li key={team.id}>
                  <PublicProfileRow
                    kind="team"
                    title={team.name}
                    subtitle={`@${team.slug}`}
                    avatarUrl={team.avatar_url}
                    href={buildPublicTeamPath(team.slug)}
                    badge={team.role === 'captain' ? 'Capitana' : undefined}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <PublicProfileEmpty>Aún no tiene equipos visibles.</PublicProfileEmpty>
          )}
        </PublicProfileSection>

        <PublicProfileSection id="player-sports-title" title="Perfil deportivo">
          <dl className="divide-y divide-slate-100">
            <div className="relative py-4 pl-12">
              <dt className="text-sm text-slate-600">
                <span className="absolute left-0 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-mulberry/5 text-mulberry">
                  <ChartBarIcon aria-hidden="true" className="h-5 w-5" />
                </span>
                Nivel
              </dt>
              <dd className="mt-0.5 break-words font-semibold text-slate-900">{profile.level || 'Por definir'}</dd>
            </div>
            <div className="relative py-4 pl-12">
              <dt className="text-sm text-slate-600">
                <span className="absolute left-0 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-mulberry/5 text-mulberry">
                  <MapIcon aria-hidden="true" className="h-5 w-5" />
                </span>
                Posiciones
              </dt>
              <dd className="mt-0.5 break-words font-semibold text-slate-900">
                {profile.positions.map((position) => position.name).join(', ') || 'Por definir'}
              </dd>
            </div>
          </dl>
        </PublicProfileSection>
      </div>
    </article>
  );
}
