import { expect, test, type Page } from '@playwright/test';
import { sanitizeNextPath, withAuthReturnPath } from '../src/modules/auth/lib/redirect';

const email = 'signup-test@example.com';
const invitation = '/teams/invite/test-invitation';
const user = {
  id: '11111111-1111-4111-8111-111111111111', email,
  aud: 'authenticated', role: 'authenticated',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { gender_identity_confirmed: true },
  identities: [{ id: 'test-identity', provider: 'email' }],
  created_at: '2026-12-18T00:00:00Z',
};

async function mockAuth(page: Page) {
  await page.route('**/auth/v1/**', route => route.fulfill({
    status: 401, json: { code: 'session_not_found', message: 'No session' },
  }));
  await page.route('**/rest/v1/**', route => route.fulfill({ json: [] }));
}

async function fillSignup(page: Page, next = '') {
  await page.goto(`/signUp${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  await page.getByPlaceholder('pelotera@gmail.com').fill(email);
  await page.locator('input[name="password"]').fill('Test-only-password-123!');
  await page.locator('input[name="gender_identity_confirmation"]').check();
}

test.beforeEach(async ({ page }) => { await mockAuth(page); });

for (const next of ['', invitation, '/convocatorias/test-token']) {
  test(`correo: solicita confirmación y conserva retorno ${next || 'sin invitación'}`, async ({ page }) => {
    let signupUrl = '';
    let payload: any;
    await page.route('**/auth/v1/signup?**', async route => {
      signupUrl = route.request().url();
      payload = route.request().postDataJSON();
      await route.fulfill({ json: user });
    });
    await fillSignup(page, next);
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByText('Cuenta creada. Revisa tu correo para verificar tu cuenta.')).toBeVisible();
    await expect(page.getByPlaceholder('Ej: Pelotera123')).toBeVisible();
    expect(payload.data.gender_identity_confirmed).toBe(true);
    expect(payload.code_challenge_method).toBe('s256');
    const callback = new URL(new URL(signupUrl).searchParams.get('redirect_to')!);
    expect(callback.pathname).toBe('/auth/callback');
    expect(callback.searchParams.has('email')).toBe(false);
    expect(callback.searchParams.get('next')).toBe(next || null);
  });

  test(`Google: inicia OAuth y conserva retorno ${next || 'sin invitación'}`, async ({ page }) => {
    let authorizeUrl = '';
    await page.route('**/auth/v1/authorize?**', route => {
      authorizeUrl = route.request().url();
      return route.fulfill({ contentType: 'text/html', body: '<p>Google OAuth test boundary</p>' });
    });
    await page.goto(`/signUp${next ? `?next=${encodeURIComponent(next)}` : ''}`);
    await page.getByRole('button', { name: 'Continuar con Google' }).click();
    await expect.poll(() => authorizeUrl).not.toBe('');
    const authorize = new URL(authorizeUrl);
    expect(authorize.searchParams.get('provider')).toBe('google');
    expect(new URL(authorize.searchParams.get('redirect_to')!).searchParams.get('next')).toBe(next || null);
  });
}

test('fallo SMTP muestra el motivo y permite reintentar sin avanzar', async ({ page }) => {
  await page.route('**/auth/v1/signup?**', route => route.fulfill({
    status: 500, json: { code: 'unexpected_failure', message: 'Error sending confirmation email' },
  }));
  await fillSignup(page);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByText(/No pudimos enviar el correo de verificación/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeEnabled();
  await expect(page.getByPlaceholder('Ej: Pelotera123')).toHaveCount(0);
});

test('cuenta existente no muestra falsamente que se envió un correo', async ({ page }) => {
  await page.route('**/auth/v1/signup?**', route => route.fulfill({ json: { ...user, identities: [] } }));
  await fillSignup(page);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByText(/Si ya tienes una cuenta con este correo/)).toBeVisible();
  await expect(page.getByPlaceholder('Ej: Pelotera123')).toHaveCount(0);
});

test('visitante sin sesión no consulta convocatorias al enfocar o refrescar el contador', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/team-invitations/pending-count')) requests.push(request.url());
  });
  await fillSignup(page);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('peloteras:team-invitations-changed'));
  });
  await page.getByRole('button', { name: 'Más información' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(requests).toEqual([]);
});

test('reenviar confirmación conserva invitación y muestra errores SMTP', async ({ page }) => {
  let callback: URL | undefined;
  await page.route('**/auth/v1/resend?**', route => {
    callback = new URL(new URL(route.request().url()).searchParams.get('redirect_to')!);
    return route.fulfill({ status: 500, json: { code: 'unexpected_failure', message: 'Error sending confirmation email' } });
  });
  await page.goto(`/signUp?step=3&email=${encodeURIComponent(email)}&next=${encodeURIComponent(invitation)}`);
  await page.getByRole('button', { name: 'Reenviar correo' }).click();
  await expect(page.getByText(/No pudimos enviar el correo de verificación/)).toBeVisible();
  expect(callback?.searchParams.get('next')).toBe(invitation);
});

for (const provider of ['email', 'google']) {
  for (const next of ['', invitation, '/convocatorias/test-token']) {
    test(`callback ${provider}: completa perfil antes del retorno ${next || 'sin invitación'}`, async ({ page }) => {
      const confirmedUser = { ...user, email_confirmed_at: '2026-12-18T00:00:00Z', app_metadata: { provider, providers: [provider] } };
      const claims = Buffer.from(JSON.stringify({ sub: user.id, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
      const accessToken = `eyJhbGciOiJIUzI1NiJ9.${claims}.test-signature`;
      await page.route('**/auth/v1/user', route => route.fulfill({ json: confirmedUser }));
      let exchanged = false;
      await page.route('**/auth/v1/token?grant_type=pkce', route => {
        const body = route.request().postDataJSON();
        exchanged = body.auth_code === 'test-code' && !!body.code_verifier;
        return route.fulfill({ json: {
          access_token: accessToken, refresh_token: 'test-refresh-token', expires_in: 3600, token_type: 'bearer', user: confirmedUser,
        } });
      });
      await page.route('**/api/team-invitations/pending-count', route => route.fulfill({ json: { count: 0 } }));
      // Start through the SDK to persist a real PKCE verifier before simulating the provider's return.
      if (provider === 'google') {
        await page.route('**/auth/v1/authorize?**', route => route.fulfill({ contentType: 'text/html', body: 'OAuth' }));
        await page.goto(`/signUp?next=${encodeURIComponent(next)}`);
        await page.getByRole('button', { name: 'Continuar con Google' }).click();
        await page.waitForURL('**/auth/v1/authorize?**');
      } else {
        await page.route('**/auth/v1/signup?**', route => route.fulfill({ json: user }));
        await fillSignup(page, next);
        await page.getByRole('button', { name: 'Continuar', exact: true }).click();
        await expect(page.getByPlaceholder('Ej: Pelotera123')).toBeVisible();
      }
      await page.goto(`/auth/callback?code=test-code${next ? `&next=${encodeURIComponent(next)}` : ''}`);
      await expect(page).toHaveURL(/\/signUp\?step=2/);
      expect(exchanged).toBe(true);
      expect(new URL(page.url()).searchParams.get('next')).toBe(next || null);
      await expect(page.getByRole('textbox', { name: /Nombre de usuaria/ })).toBeVisible();
    });
  }
}

test('retornos seguros y onboarding preservan la convocatoria', () => {
  for (const unsafe of ['https://evil.example', '//evil.example', '/\\evil.example', '/\n/evil.example', '/auth/callback?next=/']) {
    expect(sanitizeNextPath(unsafe)).toBeNull();
  }
  expect(withAuthReturnPath('/signUp?step=2', invitation)).toBe(`/signUp?step=2&next=${encodeURIComponent(invitation)}`);
  expect(withAuthReturnPath('/', invitation)).toBe(invitation);
  expect(withAuthReturnPath('/login?message=expired', invitation)).toContain('next=');
  expect(withAuthReturnPath('/auth/forgot-password?message=link_expired', '/auth/reset-password')).toBe('/auth/forgot-password?message=link_expired');
});
