import { expect, test } from '@playwright/test';
import {
  buildPublicPlayerPath,
  buildPublicTeamPath,
  getPublishedPlayerPath,
  legacyPlayerRedirect,
  normalizePlayerHandle,
} from '../src/shared/lib/publicProfilePaths';

test('los enlaces de jugadoras usan guiones y conservan los demás caracteres', () => {
  expect(buildPublicPlayerPath('Sherley C')).toBe('/jugadora/@sherley-c');
  expect(normalizePlayerHandle('%40sherley-c')).toBe('sherley-c');
  expect(normalizePlayerHandle('%40Mar%C3%ADa%20Sol')).toBe('maría-sol');
  expect(buildPublicPlayerPath('  @María  Del Carmen  ')).toBe('/jugadora/@mar%C3%ADa-del-carmen');
  expect(buildPublicPlayerPath('Ana_2.0')).toBe('/jugadora/@ana_2.0');
  expect(buildPublicPlayerPath('Ana-María Del Carmen')).toBe('/jugadora/@ana-mar%C3%ADa-del-carmen');
  expect(getPublishedPlayerPath({ username: 'Ana B', onboarding_step: 2 })).toBe('/jugadora/@ana-b');
  expect(getPublishedPlayerPath({ username: 'Ana B', onboarding_step: 1 })).toBeNull();
  expect(buildPublicTeamPath('machukis-2-0')).toBe('/equipo/@machukis-2-0');
});

test('solo se redirigen los enlaces antiguos de jugadoras con espacios', () => {
  expect(legacyPlayerRedirect('/jugadora/@mar%C3%ADa%20%20sol')).toBe('/jugadora/@mar%C3%ADa-sol');
  expect(legacyPlayerRedirect('/jugadora/@sherley-c')).toBeNull();
  expect(legacyPlayerRedirect('/jugadora/@ana%2520b')).toBeNull();
  expect(legacyPlayerRedirect('/equipo/@machukis-2-0')).toBeNull();
});

test('el enlace anterior redirige una sola vez y conserva los parámetros', async ({ request }) => {
  const response = await request.get('/jugadora/@sherley%20c?origen=equipo', { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  const destination = new URL(response.headers().location, response.url());
  expect(destination.pathname).toBe('/jugadora/@sherley-c');
  expect(destination.search).toBe('?origen=equipo');
});
