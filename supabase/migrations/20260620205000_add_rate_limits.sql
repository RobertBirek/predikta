CREATE TABLE IF NOT EXISTS public.rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket text NOT NULL,
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket, key, window_start)
);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_rate_limit(
  _bucket text,
  _key text,
  _window_seconds integer,
  _max_requests integer
)
RETURNS TABLE(allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  window_start_ts timestamptz;
  next_count integer;
BEGIN
  window_start_ts := to_timestamp(floor(extract(epoch from now()) / _window_seconds) * _window_seconds);

  INSERT INTO public.rate_limits(bucket, key, window_start, count)
  VALUES (_bucket, _key, window_start_ts, 1)
  ON CONFLICT (bucket, key, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1, updated_at = now()
  RETURNING public.rate_limits.count INTO next_count;

  IF next_count <= _max_requests THEN
    RETURN QUERY SELECT true, 0;
  ELSE
    RETURN QUERY
      SELECT false, GREATEST(_window_seconds - EXTRACT(EPOCH FROM (now() - window_start_ts))::integer, 0);
  END IF;
END;
$$;
