import { randomBytes } from 'node:crypto';
import { expect, test } from './support/teamInvitations.fixture';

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
    if (next) {
      await expect(page).toHaveURL(/\/convocatorias\?invitation=\d+/, { timeout: 30000 });
      await expect(page.locator('article').filter({ hasText: team.name })).toContainText('Pendiente');
    } else {
      await expect(page).toHaveURL(url => url.pathname === '/', { timeout: 30000 });
    }
    const { data: profile, error } = await admin.from('profile')
      .select('is_profile_complete, username').eq('user', user.id).single();
    expect(error).toBeNull();
    expect(profile).toMatchObject({ is_profile_complete: true, username: `test${tag}` });
  });
}
