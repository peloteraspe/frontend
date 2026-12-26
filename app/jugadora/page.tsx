import Link from 'next/link';
import { redirect } from 'next/navigation';
import { enforceOnboardingGuard } from '@modules/auth/lib/onboarding.server';
import { getPublishedPlayerPath } from '@shared/lib/publicProfilePaths';

export default async function MyPublicPlayerProfile() {
  const { profile } = await enforceOnboardingGuard({ requireAuth: true });

  const publicPath = getPublishedPlayerPath(profile);
  if (publicPath) redirect(publicPath);

  return (
    <section className="site-shell py-8">
      <h1 className="text-2xl font-bold text-slate-900">Tu perfil aún no está publicado</h1>
      <Link href="/profile" className="mt-4 inline-block font-semibold text-mulberry underline">
        Editar perfil
      </Link>
    </section>
  );
}
