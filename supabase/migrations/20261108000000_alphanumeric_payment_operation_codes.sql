BEGIN;

DROP TRIGGER assistants_enforce_event_capacity ON public.assistants;

ALTER TABLE public.assistants
  ALTER COLUMN "operationNumber" TYPE text USING "operationNumber"::text;

CREATE TRIGGER assistants_enforce_event_capacity
BEFORE INSERT OR UPDATE OF state, event, "operationNumber" ON public.assistants
FOR EACH ROW EXECUTE FUNCTION public.enforce_event_capacity_on_assistants();

ALTER TABLE public.team_event_registration
  DROP CONSTRAINT team_event_registration_operation_number_check,
  ADD CONSTRAINT team_event_registration_operation_number_check
    CHECK (operation_number ~ '^[A-Za-z0-9]{1,20}$');

CREATE OR REPLACE FUNCTION public.create_team_event_registration(
  p_event_id BIGINT,
  p_team_id BIGINT,
  p_member_user_ids UUID[],
  p_operation_number TEXT,
  p_payment_method_id BIGINT
)
RETURNS public.team_event_registration
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_event public.event%ROWTYPE;
  v_team public.team%ROWTYPE;
  v_registration public.team_event_registration%ROWTYPE;
  v_member public.team_member%ROWTYPE;
  v_member_user_id UUID;
  v_assistant_id BIGINT;
  v_selected_count INTEGER;
  v_active_count INTEGER;
  v_occupied_count INTEGER;
  v_min_players INTEGER;
  v_max_players INTEGER;
  v_price_mode TEXT;
  v_configured_price NUMERIC;
  v_total_amount NUMERIC;
  v_member_unit_price NUMERIC;
  v_operation_number TEXT := btrim(COALESCE(p_operation_number, ''));
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF v_operation_number !~ '^[A-Za-z0-9]{1,20}$' THEN RAISE EXCEPTION 'OPERATION_NUMBER_INVALID'; END IF;
  IF p_member_user_ids IS NULL OR cardinality(p_member_user_ids) = 0 THEN
    RAISE EXCEPTION 'TEAM_MEMBERS_REQUIRED';
  END IF;

  SELECT count(*), count(DISTINCT member_id)
  INTO v_selected_count, v_active_count
  FROM unnest(p_member_user_ids) AS selected(member_id);
  IF v_selected_count <> v_active_count THEN RAISE EXCEPTION 'DUPLICATE_TEAM_MEMBER'; END IF;

  SELECT * INTO v_event FROM public.event WHERE id = p_event_id FOR UPDATE;
  IF v_event.id IS NULL OR v_event.is_published = false THEN RAISE EXCEPTION 'EVENT_NOT_AVAILABLE'; END IF;
  IF NOT v_event.allows_team_registration THEN RAISE EXCEPTION 'TEAM_REGISTRATION_DISABLED'; END IF;
  IF COALESCE(v_event.end_time, v_event.start_time) <= now() THEN RAISE EXCEPTION 'EVENT_ENDED'; END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public."eventPaymentMethod" link
    JOIN public."paymentMethod" method ON method.id = link."paymentMethod"
    WHERE link.event = p_event_id
      AND link."paymentMethod" = p_payment_method_id
      AND method.is_active = true
  ) THEN RAISE EXCEPTION 'PAYMENT_METHOD_NOT_AVAILABLE'; END IF;

  SELECT * INTO v_team FROM public.team
  WHERE id = p_team_id AND is_active = true AND deleted_at IS NULL FOR UPDATE;
  IF v_team.id IS NULL THEN RAISE EXCEPTION 'TEAM_NOT_FOUND'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.team_member captain
    WHERE captain.team_id = p_team_id AND captain.user_id = v_user_id
      AND captain.role = 'captain' AND captain.status = 'active'
  ) THEN RAISE EXCEPTION 'CAPTAIN_REQUIRED'; END IF;

  SELECT count(*) INTO v_active_count
  FROM public.team_member member
  WHERE member.team_id = p_team_id AND member.status = 'active'
    AND member.user_id = ANY(p_member_user_ids);
  IF v_active_count <> v_selected_count THEN RAISE EXCEPTION 'ACTIVE_TEAM_MEMBERS_REQUIRED'; END IF;

  v_min_players := COALESCE(v_event.team_registration_min_players, 2);
  v_max_players := COALESCE(v_event.team_registration_max_players, v_event.max_users, 1000);
  IF v_selected_count < v_min_players OR v_selected_count > v_max_players THEN
    RAISE EXCEPTION 'TEAM_SIZE_OUT_OF_RANGE';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_event_registration registration
    WHERE registration.event_id = p_event_id AND registration.team_id = p_team_id
      AND registration.state IN ('pending', 'approved')
  ) THEN RAISE EXCEPTION 'TEAM_ALREADY_REGISTERED'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.assistants assistant
    WHERE assistant.event = p_event_id
      AND assistant.user = ANY(p_member_user_ids)
      AND lower(COALESCE(assistant.state, '')) IN ('pending', 'approved')
  ) THEN RAISE EXCEPTION 'MEMBER_ALREADY_REGISTERED'; END IF;

  SELECT count(*) INTO v_occupied_count
  FROM public.assistants assistant
  WHERE assistant.event = p_event_id
    AND lower(COALESCE(assistant.state, '')) IN ('pending', 'approved');
  IF COALESCE(v_event.max_users, 0) > 0
     AND v_occupied_count + v_selected_count > v_event.max_users THEN
    RAISE EXCEPTION 'EVENT_SOLD_OUT';
  END IF;

  v_price_mode := COALESCE(v_event.team_registration_price_mode, 'per_player');
  IF v_price_mode = 'fixed_team' THEN
    v_configured_price := v_event.team_registration_fixed_price;
    IF v_configured_price IS NULL OR v_configured_price < 0 THEN
      RAISE EXCEPTION 'TEAM_FIXED_PRICE_INVALID';
    END IF;
    v_total_amount := v_configured_price;
    v_member_unit_price := 0;
  ELSE
    v_configured_price := COALESCE(v_event.price, 0);
    v_total_amount := v_configured_price * v_selected_count;
    v_member_unit_price := v_configured_price;
  END IF;

  INSERT INTO public.team_event_registration(
    event_id, team_id, registered_by_user_id, operation_number,
    unit_price, participant_count, total_amount, state, price_mode, payment_method_id
  ) VALUES (
    p_event_id, p_team_id, v_user_id, v_operation_number,
    v_configured_price, v_selected_count, v_total_amount, 'pending', v_price_mode, p_payment_method_id
  ) RETURNING * INTO v_registration;

  FOREACH v_member_user_id IN ARRAY p_member_user_ids LOOP
    SELECT * INTO v_member FROM public.team_member
    WHERE team_id = p_team_id AND user_id = v_member_user_id AND status = 'active';

    INSERT INTO public.assistants(event, "user", "operationNumber", state, team_event_registration_id, team_id)
    VALUES (p_event_id, v_member_user_id, v_operation_number, 'pending', v_registration.id, p_team_id)
    RETURNING id INTO v_assistant_id;

    INSERT INTO public.team_event_registration_member(
      registration_id, team_member_id, user_id, assistant_id, unit_price
    ) VALUES (
      v_registration.id, v_member.id, v_member_user_id, v_assistant_id, v_member_unit_price
    );
  END LOOP;

  RETURN v_registration;
END;
$$;

COMMIT;
