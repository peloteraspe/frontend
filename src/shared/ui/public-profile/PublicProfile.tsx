import { CalendarDaysIcon, ChevronRightIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import type { ReactNode } from 'react';

type AvatarProps = {
  kind: 'player' | 'team';
  avatarUrl: string | null;
  name: string;
};

function getInitials(name: string) {
  const [first = '', second] = name.trim().replace(/^@/, '').split(/\s+/);
  return (second ? first.slice(0, 1) + second.slice(0, 1) : first.slice(0, 2)).toUpperCase();
}

function ProfileAvatar({ kind, avatarUrl, name, large }: AvatarProps & { large?: boolean }) {
  const shape = kind === 'player' ? 'rounded-full' : large ? 'rounded-2xl' : 'rounded-lg';
  const color = kind === 'player' ? 'bg-mulberry/[0.07]' : 'bg-primary/[0.15]';
  const size = large
    ? 'h-16 w-16 text-2xl sm:h-28 sm:w-28 sm:text-4xl'
    : 'h-11 w-11 text-sm';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-mulberry/10 font-eastman-bold font-bold uppercase text-mulberry ${shape} ${color} ${size}`}
    >
      {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : getInitials(name)}
    </span>
  );
}

type HeaderProps = AvatarProps & {
  handle?: string;
  since?: string | null;
  action?: ReactNode;
};

const joinDateFormatter = new Intl.DateTimeFormat('es-PE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function PublicProfileHeader({ kind, name, avatarUrl, handle, since, action }: HeaderProps) {
  const date = since ? new Date(since) : null;
  const memberSince = date && Number.isFinite(date.getTime()) ? joinDateFormatter.format(date) : null;

  return (
    <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-4 border-b border-slate-200 pb-6 sm:gap-x-6 sm:gap-y-2 sm:pb-8 md:grid-cols-[auto_minmax(0,1fr)_auto]">
      <div className="flex sm:row-span-2">
        <ProfileAvatar kind={kind} avatarUrl={avatarUrl} name={name} large />
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-mulberry">
          <span aria-hidden="true" className="h-0.5 w-5 bg-primary" />
          {kind === 'player' ? 'Jugadora' : 'Equipo'}
        </p>
        <h1 className="mt-1.5 font-eastman-extrabold text-[clamp(1.5rem,5.8vw,2.75rem)] font-extrabold leading-[1.1] tracking-tight text-slate-900 [overflow-wrap:anywhere]">
          {name}
        </h1>
        {handle && <p className="mt-1 break-all text-sm font-semibold text-plum">@{handle}</p>}
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 sm:col-span-1 sm:col-start-2 sm:row-start-2 sm:self-start sm:text-sm">
        <span className="inline-flex items-center gap-2 font-medium text-success-foreground">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success-dark" />
          {kind === 'team' ? 'Equipo activo' : 'Perfil activo'}
        </span>
        {memberSince && (
          <span className="inline-flex items-center gap-1.5">
            <CalendarDaysIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            En Peloteras desde {memberSince}
          </span>
        )}
      </div>
      {action && (
        <div className="col-span-2 justify-self-start sm:col-span-1 sm:col-start-2 md:col-start-3 md:row-span-2 md:row-start-1 md:justify-self-end">
          {action}
        </div>
      )}
    </header>
  );
}

type SectionProps = {
  id: string;
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
};

export function PublicProfileSection({ id, title, count, action, children }: SectionProps) {
  return (
    <section aria-labelledby={id} className="premium-card min-w-0 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 id={id} className="font-eastman-bold text-xl font-bold leading-tight tracking-tight text-slate-900">
            {title}
          </h2>
          {count !== undefined && (
            <span className="inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-mulberry/[0.07] px-2 py-0.5 text-xs font-semibold tabular-nums text-mulberry">
              {count}
            </span>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

type RowProps = Omit<AvatarProps, 'name'> & {
  title: string;
  subtitle?: string;
  href?: string;
  badge?: string;
};

export function PublicProfileRow({ title, subtitle, avatarUrl, kind, href, badge }: RowProps) {
  const content = (
    <>
      <ProfileAvatar kind={kind} avatarUrl={avatarUrl} name={title} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="min-w-0 text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] group-hover:text-mulberry">{title}</span>
          {badge && (
            <span className="rounded-full bg-primary/[0.15] px-2 py-0.5 text-xs font-semibold text-mulberry">{badge}</span>
          )}
        </span>
        {subtitle && <span className="mt-0.5 block break-words text-xs text-slate-600">{subtitle}</span>}
      </span>
    </>
  );
  const rowClass = 'flex items-center gap-3 py-3';

  return href ? (
    <Link
      href={href}
      className={`group -mx-2 rounded-lg px-2 transition-colors hover:bg-mulberry/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-mulberry ${rowClass}`}
    >
      {content}
      <ChevronRightIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-plum" />
    </Link>
  ) : (
    <div className={rowClass}>{content}</div>
  );
}

export function PublicProfileEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center text-sm text-slate-600">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-mulberry/[0.06] text-plum">
        <UserGroupIcon aria-hidden="true" className="h-6 w-6" />
      </span>
      {children}
    </div>
  );
}
