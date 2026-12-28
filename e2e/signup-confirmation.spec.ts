import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test, type TeamInvitationScenario } from './support/teamInvitations.fixture';

async function fillProfile(page: Page, tag: string) {
  await expect(page.locator('[name="gender_identity_confirmation_step_2"]')).toBeChecked();
  await page.getByPlaceholder('Ej: Pelotera123').fill(`test${tag}`);
  const phone = page.getByPlaceholder('999 999 999');
  await phone.click();
  await phone.press('End');
  await phone.pressSequentially('987654321');
  await phone.blur();
  await expect(page.locator('input[name="phone"]')).toHaveValue('+51987654321');
  await page.getByRole('button', { name: /Fecha de nacimiento/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('gridcell', { name: /^10 de / }).click();
  for (const id of ['player_position', 'level_id']) {
    const field = page.locator(`#select-${id}`);
    await field.press('ArrowDown');
    await expect(page.getByRole('option').first()).toBeVisible();
    await field.press('Enter');
    await field.press('Escape');
  }
  const submit = page.getByRole('button', { name: 'Continuar', exact: true });
  await expect(submit).toBeEnabled();
  await submit.click();
}

async function checkProfile(
  admin: TeamInvitationScenario['admin'], userId: string, tag: string, confirmed: boolean
) {
  const { data: profile, error } = await admin.from('profile')
    .select('is_profile_complete, onboarding_step, username, profile_position(position_id)')
    .eq('user', userId).single();
  expect(error).toBeNull();
  expect(profile).toMatchObject({
    is_profile_complete: true, onboarding_step: 2, username: `test${tag}`,
  });
  expect(profile?.profile_position).toHaveLength(1);
  const { data, error: authError } = await admin.auth.admin.getUserById(userId);
  expect(authError).toBeNull();
  expect(Boolean(data.user?.email_confirmed_at)).toBe(confirmed);
  expect(data.user?.user_metadata).toMatchObject({
    username: `test${tag}`, phone: '+51987654321', birth_date: expect.stringMatching(/^\d{4}-\d{2}-10$/),
  });
}

for (const mode of ['directo', 'enlace general', 'invitación privada']) {
  test(`alta con confirmación real de Supabase: ${mode}`, async ({ page, teamScenario }) => {
    const { admin, captain, team } = teamScenario;
    const tag = randomBytes(5).toString('hex');
    const email = `codex.signup.${tag}@example.test`;
    let next = '';
    if (mode === 'enlace general') next = `/teams/invite/${team.invitationToken}`;
    if (mode === 'invitación privada') {
      const { data, error } = await admin.from('team_invitation').insert({
        team_id: team.id, invited_by_user_id: captain.id, invitee_email: email,
        delivery_method: 'email', source: 'captain_search',
      }).select('invitation_token').single();
      if (error) throw error;
      next = `/convocatorias/${data.invitation_token}`;
    }

    const { user, tokenHash } = await teamScenario.signupLink(email);
    expect(user.email_confirmed_at).toBeFalsy();
    const params = new URLSearchParams({ token_hash: tokenHash, type: 'signup' });
    if (next) params.set('next', next);
    await page.goto(`/auth/callback?${params}`);
    await expect(page).toHaveURL(/\/signUp\?step=2/);
    expect(new URL(page.url()).searchParams.get('next')).toBe(next || null);
    await fillProfile(page, tag);
    if (next) {
      await expect(page).toHaveURL(/\/convocatorias\?invitation=\d+/, { timeout: 30000 });
      await expect(page.locator('article').filter({ hasText: team.name })).toContainText('Pendiente');
    } else {
      await expect(page).toHaveURL(url => url.pathname === '/', { timeout: 30000 });
    }
    await checkProfile(teamScenario.admin, user.id, tag, true);
  });
}

for (const valid of [true, false]) {
  test(`perfil antes de verificar el correo con comprobante ${valid ? 'válido' : 'incorrecto'}`, async ({
    page, teamScenario,
  }) => {
    const tag = randomBytes(5).toString('hex');
    const email = `codex.signup.${tag}@example.test`;
    let id = '';
    let token = '';
    await page.route('**/auth/v1/signup?**', async route => {
      const challenge = route.request().postDataJSON().data.signup_challenge;
      expect(challenge).toMatch(/^[a-f0-9]{64}$/);
      const { user, tokenHash } = await teamScenario.signupLink(email, valid ? challenge : 'invalid');
      id = user.id;
      token = tokenHash;
      await route.fulfill({ json: user });
    });
    await page.goto('/signUp');
    await page.getByPlaceholder('pelotera@gmail.com').fill(email);
    await page.locator('input[name="password"]').fill('Test-only-password-123!');
    await page.locator('input[name="gender_identity_confirmation"]').check();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await fillProfile(page, tag);
    if (!valid) {
      await expect(page).toHaveURL(/\/login/);
      const { data, error } = await teamScenario.admin.from('profile').select('id').eq('user', id);
      expect(error).toBeNull();
      expect(data).toEqual([]);
      return;
    }
    await expect(page.getByRole('button', { name: 'Reenviar correo' })).toBeVisible();
    await checkProfile(teamScenario.admin, id, tag, false);
    await page.goto(`/auth/callback?token_hash=${token}&type=signup`);
    await expect(page).toHaveURL(url => url.pathname === '/', { timeout: 30000 });
    await checkProfile(teamScenario.admin, id, tag, true);
  });
}
