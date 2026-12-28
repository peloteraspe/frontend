BEGIN;

-- Keep the original display name. Old names with spaces and new names with
-- hyphens share one case-insensitive namespace for public player URLs.
ALTER TABLE public.profile
  ADD COLUMN public_handle text GENERATED ALWAYS AS (
    lower(regexp_replace(ltrim(btrim(username), '@'), '[[:space:]]+', '-', 'g'))
  ) STORED,
  ADD CONSTRAINT profile_public_handle_key UNIQUE (public_handle);

NOTIFY pgrst, 'reload schema';
COMMIT;
