BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.plan(4);

INSERT INTO public.profile (id, username) VALUES (-90101, 'Ámbar  Prueba');

SELECT extensions.is(
  (SELECT public_handle FROM public.profile WHERE id = -90101),
  'ámbar-prueba',
  'Handle collapses whitespace and preserves accents'
);
SELECT extensions.is(
  (SELECT username FROM public.profile WHERE id = -90101),
  'Ámbar  Prueba',
  'Display name is unchanged'
);
SELECT extensions.throws_ok(
  $$ INSERT INTO public.profile (id, username) VALUES (-90102, 'ÁMBAR-prueba') $$,
  '23505', NULL,
  'Another user cannot claim the same public URL'
);

UPDATE public.profile SET username = 'Prueba_2.0' WHERE id = -90101;
SELECT extensions.is(
  (SELECT public_handle FROM public.profile WHERE id = -90101),
  'prueba_2.0',
  'Renaming a profile recalculates the public handle'
);

SELECT * FROM extensions.finish();
ROLLBACK;
