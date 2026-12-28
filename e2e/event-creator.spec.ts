import { expect, test } from '@playwright/test';

test('el avatar y el nombre de la creadora forman un único enlace en la tarjeta', async ({ page }) => {
  await page.route('**/api/events?*', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 'creator-test',
            title: 'Pichanga de prueba',
            eventTypeName: 'Pichanga',
            levelName: 'Principiante',
            location: { lat: -12.04, lng: -77.03 },
            price: 15,
            createdBy: 'Nombre anterior',
            creator: { username: '@Ana Sol', avatarUrl: '/assets/cursor-ball.svg' },
          },
        ],
      },
    })
  );
  await page.route('https://maps.googleapis.com/**', (route) => route.abort());
  await page.goto('/events');

  const card = page.locator('[data-event-id="creator-test"] article');
  const profile = card.getByRole('link', { name: 'Ver perfil de Ana Sol' });
  await expect(profile).toHaveAttribute('href', '/jugadora/@ana-sol');
  await expect(card.locator('a[href^="/jugadora/"]')).toHaveCount(1);
  await expect(card).not.toContainText('@Ana Sol');

  const label = card.getByText('Organiza:', { exact: true });
  await label.hover();
  await expect(label).toHaveCSS('cursor', 'text');
  await expect(profile).toHaveCSS('transform', 'none');
  await label.click();
  await expect(page).toHaveURL(/\/events$/);

  for (const part of [profile.locator('img'), profile.getByText('Ana Sol', { exact: true })]) {
    await part.hover();
    await expect(part).toHaveCSS('cursor', /cursor-ball\.svg/);
    await expect(profile).toHaveCSS('transform', /matrix\(1\.1,/);
  }

  await page.mouse.move(0, 0);
  await card.getByRole('link', { name: /Ver detalles/ }).focus();
  await page.keyboard.press('Tab');
  await expect(profile).toBeFocused();
  await expect(profile).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button')).toBeFocused();
});

test('las tarjetas conservan fecha, modalidad, precio y cupos en pantallas angostas', async ({ page }) => {
  const event = {
    title: 'Partido de verano',
    levelName: 'Principiante',
    district: 'Jesús María',
    placeText: 'Campo de Marte',
    location: { lat: -12.04, lng: -77.03 },
    startTime: '2030-01-27T00:00:00Z',
    endTime: '2030-01-27T01:30:00Z',
    creator: { username: 'Ana Sol', avatarUrl: null },
  };
  await page.route('**/api/events?*', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            ...event,
            id: 'individual',
            eventTypeName: 'Partido',
            registrationMode: 'individual',
            price: 15,
            placesLeft: 4,
          },
          {
            ...event,
            id: 'team',
            eventTypeName: 'Partido entre equipos',
            registrationMode: 'team',
            priceUnit: 'team',
            price: 120,
            placesLeft: 1,
          },
        ],
      },
    })
  );
  await page.route('https://maps.googleapis.com/**', (route) => route.abort());
  await page.goto('/events');

  const single = page.locator('[data-event-id="individual"] article');
  const team = page.locator('[data-event-id="team"] article');
  await expect(single.getByText('Pichanga libre')).toBeVisible();
  await expect(single.locator('header img')).toHaveAttribute('src', /images.*ball\.|media.*ball\./);
  await expect(single.locator('header img')).not.toHaveAttribute('src', /double-ball/);
  await expect(single.getByText('Por jugadora')).toBeVisible();
  await expect(single.getByText('4 cupos libres')).toBeVisible();
  await expect(team.getByText('Versus de equipos')).toBeVisible();
  await expect(team.locator('header img')).toHaveAttribute('src', /double-ball/);
  await expect(team.getByText('Por equipo')).toBeVisible();
  await expect(team.getByText('1 cupo libre')).toBeVisible();

  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const card of [single, team]) {
      await expect(card.locator('time')).toContainText('26');
      await expect(card.getByText('Jesús María · Campo de Marte')).toBeVisible();
      await expect(card.locator('header img')).toHaveAttribute('alt', '');
      expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const target of await card.locator('a,button').all()) {
        const box = await target.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(24);
        expect(box?.height).toBeGreaterThanOrEqual(24);
      }
    }
  }
});
