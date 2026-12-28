import { expect, test } from '@playwright/test';
import {
  profileInitials,
  sampleHeroPlayers,
} from '../src/modules/home/model/heroVerifiedPlayer';

test('la esfera llena los 70 puntos sin repetir ni fijar la muestra entre recargas', () => {
  const players = Array.from({ length: 323 }, (_, index) => ({
    profileHandle: `jugadora${index}`,
    avatarUrl: index % 2 ? null : '/foto.png',
    initials: 'JU',
  }));
  const cached = Object.freeze(players);
  const first = sampleHeroPlayers(cached);
  const second = sampleHeroPlayers(cached);

  expect(first).toHaveLength(70);
  expect(new Set(first.map((player) => player.profileHandle)).size).toBe(70);
  expect(new Set(first)).not.toEqual(new Set(second));
  expect(first.some((player) => !player.avatarUrl)).toBe(true);
  expect(first.some((player) => player.avatarUrl)).toBe(true);
});

test('la esfera aprovecha todos los perfiles disponibles cuando hay menos de 70', () => {
  const players = Array.from({ length: 40 }, (_, index) => ({
    profileHandle: `jugadora${index}`,
    avatarUrl: '/foto.png',
    initials: 'JU',
  }));
  expect(new Set(sampleHeroPlayers(players))).toEqual(new Set(players));
  expect(sampleHeroPlayers([])).toEqual([]);
});

test('las iniciales usan las dos primeras letras del nombre de perfil', () => {
  expect(profileInitials('Andrea Monroy')).toBe('AN');
  expect(profileInitials('@_ámbar')).toBe('ÁM');
  expect(profileInitials('Elena_10')).toBe('EL');
});
