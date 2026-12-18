import {
  ArrowTopRightOnSquareIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  UserCircleIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import type {
  CaptainTeamInvitationCard,
  PublicTeamProfile,
  TeamMemberRole,
} from '@modules/teams/model/types';
import InstagramIcon from '@shared/ui/icons/social/InstagramIcon';
import TiktokIcon from '@shared/ui/icons/social/TiktokIcon';
import {
  PublicProfileEmpty,
  PublicProfileHeader,
  PublicProfileRow,
  PublicProfileSection,
} from '@shared/ui/public-profile/PublicProfile';
import { buildPublicPlayerPath } from '@shared/lib/publicProfilePaths';
import TeamWhatsAppShareButton from '@shared/ui/TeamWhatsAppShareButton';
import TeamInvitationManager from './TeamInvitationManager';
import CaptainTeamInvitationsPanel from './CaptainTeamInvitationsPanel';
import TeamInvitationLinkManager from './TeamInvitationLinkManager';
import TeamManagementPanel from './TeamManagementPanel';

type Props = {
  profile: PublicTeamProfile;
  canManageInvitations?: boolean;
  captainInvitations?: CaptainTeamInvitationCard[];
  viewerRole?: TeamMemberRole | null;
  isFeatured?: boolean;
};

function getSocialUsername(network: 'instagram' | 'tiktok', value: string) {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      const candidate = network === 'tiktok'
        ? segments.find((segment) => segment.startsWith('@')) || segments[0]
        : segments[0];
      if (candidate) return candidate.replace(/^@+/, '');
    } catch {
      // El valor legado se mostrará sin el prefijo si no puede parsearse como URL.
    }
  }

  return trimmed.replace(/^@+/, '');
}

function getSocialUrl(network: 'instagram' | 'tiktok', value: string) {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const hostname = url.hostname.replace(/^www\./, '').toLowerCase();
      const expectedHostname = network === 'instagram' ? 'instagram.com' : 'tiktok.com';
      if (hostname === expectedHostname) return url.toString();
    } catch {
      // Continúa con el formato normalizado para no generar un enlace roto.
    }
  }

  const cleanUsername = getSocialUsername(network, trimmed);
  return network === 'instagram'
    ? `https://www.instagram.com/${cleanUsername}`
    : `https://www.tiktok.com/@${cleanUsername}`;
}

function SocialLink({ network, value }: { network: 'instagram' | 'tiktok'; value: string }) {
  const isInstagram = network === 'instagram';
  return (
    <a
      href={getSocialUrl(network, value)}
      target="_blank"
      rel="noreferrer"
      className="group flex items-center gap-3 rounded-lg py-3 text-slate-800 transition-colors hover:text-mulberry focus-visible:outline focus-visible:outline-2 focus-visible:outline-mulberry"
    >
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mulberry/5">
        {isInstagram ? <InstagramIcon /> : <TiktokIcon />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{isInstagram ? 'Instagram' : 'TikTok'}</span>
        <span className="block break-words text-xs text-slate-600">@{getSocialUsername(network, value)}</span>
      </span>
      <ArrowTopRightOnSquareIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-plum" />
    </a>
  );
}

const eventDateFormatter = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});

function formatEventStart(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? eventDateFormatter.format(date) : 'Fecha por confirmar';
}

export default function TeamPublicProfilePage({
  profile,
  canManageInvitations = false,
  captainInvitations = [],
  viewerRole = null,
  isFeatured = false,
}: Props) {
  const { team, members, events } = profile;
  const captain = members.find((member) => member.role === 'captain');
  const hasSocialLinks = Boolean(team.instagram_username || team.tiktok_username);

  return (
    <article className="site-shell max-w-7xl pt-7 pb-12 sm:pt-10 lg:pt-12">
      <PublicProfileHeader
        kind="team"
        name={team.name}
        handle={team.slug}
        avatarUrl={team.avatar_url}
        since={team.created_at}
        action={<TeamWhatsAppShareButton teamName={team.name} compactOnMobile />}
      />

      <div className="mt-7 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.5fr)] lg:gap-7">
        <div className="min-w-0 space-y-5">
          <PublicProfileSection
            id="team-members-title"
            title="Jugadoras"
            count={members.length}
            action={canManageInvitations ? <TeamInvitationManager teamId={team.id} /> : undefined}
          >
            {members.length > 0 ? (
              <ul className="grid gap-x-6 sm:grid-cols-2">
                {members.map((member, index) => (
                  <li key={member.id} className="min-w-0 border-t border-slate-100 first:border-t-0 sm:[&:nth-child(2)]:border-t-0">
                    <PublicProfileRow
                      kind="player"
                      title={member.username ? `@${member.username}` : `Jugadora ${index + 1}`}
                      badge={member.role === 'captain' ? 'Capitana' : undefined}
                      href={member.username ? buildPublicPlayerPath(member.username) : undefined}
                      avatarUrl={member.avatar_url}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <PublicProfileEmpty>Aún no hay jugadoras visibles.</PublicProfileEmpty>
            )}
          </PublicProfileSection>

          {canManageInvitations ? (
            <CaptainTeamInvitationsPanel
              key={captainInvitations
                .map((invitation) => `${invitation.id}:${invitation.status}:${invitation.emailDeliveryStatus}`)
                .join('|')}
              initialInvitations={captainInvitations}
            />
          ) : null}

          {events.length > 0 ? (
            <PublicProfileSection id="team-events-title" title="Eventos del equipo">
              <ul className="divide-y divide-slate-100">
                {events.map(({ registrationId, participantCount, event }) => (
                  <li key={registrationId}>
                    <Link
                      href={`/events/${event.id}`}
                      className="group flex items-center gap-3 rounded-lg py-3.5 transition-colors hover:bg-mulberry/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-mulberry"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-mulberry/5 text-mulberry">
                        <CalendarDaysIcon aria-hidden="true" className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-semibold text-slate-900 group-hover:text-mulberry">
                          {event.title}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-slate-600">
                          {formatEventStart(event.startTime)} · {participantCount} {participantCount === 1 ? 'inscrita' : 'inscritas'}
                        </span>
                      </span>
                      <ChevronRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-plum" />
                    </Link>
                  </li>
                ))}
              </ul>
            </PublicProfileSection>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-5">
          <PublicProfileSection id="team-info-title" title="Acerca del equipo">
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex items-baseline justify-between gap-3 py-3.5">
                <dt className="inline-flex shrink-0 items-center gap-2 text-slate-600">
                  <UserCircleIcon aria-hidden="true" className="h-4 w-4 text-plum" />
                  Capitana
                </dt>
                <dd className="min-w-0 break-words text-right font-semibold text-slate-900">
                  {captain?.username ? `@${captain.username}` : 'Por confirmar'}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-3.5">
                <dt className="inline-flex items-center gap-2 text-slate-600">
                  <UserGroupIcon aria-hidden="true" className="h-4 w-4 text-plum" />
                  Integrantes
                </dt>
                <dd className="text-right font-semibold tabular-nums text-slate-900">
                  {members.length} de {team.max_members}
                </dd>
              </div>
            </dl>
          </PublicProfileSection>

          <PublicProfileSection id="team-socials-title" title="Redes del equipo">
            {hasSocialLinks ? (
              <div className="divide-y divide-slate-100">
                {team.instagram_username ? <SocialLink network="instagram" value={team.instagram_username} /> : null}
                {team.tiktok_username ? <SocialLink network="tiktok" value={team.tiktok_username} /> : null}
              </div>
            ) : (
              <p className="py-4 text-sm leading-6 text-slate-600">Este equipo todavía no agregó redes sociales.</p>
            )}
          </PublicProfileSection>

          {viewerRole ? (
            <TeamManagementPanel team={team} members={members} viewerRole={viewerRole} isFeatured={isFeatured} />
          ) : null}
          {canManageInvitations ? <TeamInvitationLinkManager teamId={team.id} /> : null}
        </aside>
      </div>
    </article>
  );
}
