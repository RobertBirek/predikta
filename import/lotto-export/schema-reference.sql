--
-- PostgreSQL database dump
--

\restrict M6AuyJnK3LNfSFnVexku8rS77RA2C5WxMYGmic6sobgFLmYKrctucdVSz4y7XcJ

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.9

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'admin',
    'user'
);


--
-- Name: count_draws_without_prizes(uuid[], date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.count_draws_without_prizes(p_game_ids uuid[], p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COUNT(*)::integer
  FROM draw_results dr
  WHERE dr.game_id = ANY(p_game_ids)
    AND dr.draw_number IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM prize_tiers pt WHERE pt.draw_result_id = dr.id)
    AND (p_start_date IS NULL OR dr.draw_date <= p_start_date)
    AND (p_end_date IS NULL OR dr.draw_date >= p_end_date)
$$;


--
-- Name: draws_without_prizes(uuid[], date, date, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.draws_without_prizes(p_game_ids uuid[], p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_limit integer DEFAULT 30) RETURNS TABLE(id uuid, game_id uuid, draw_number integer, draw_date date, slug text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT dr.id, dr.game_id, dr.draw_number, dr.draw_date, g.slug
  FROM draw_results dr
  JOIN games g ON g.id = dr.game_id
  WHERE dr.game_id = ANY(p_game_ids)
    AND dr.draw_number IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM prize_tiers pt WHERE pt.draw_result_id = dr.id)
    AND (p_start_date IS NULL OR dr.draw_date <= p_start_date)
    AND (p_end_date IS NULL OR dr.draw_date >= p_end_date)
  ORDER BY dr.draw_date DESC
  LIMIT p_limit
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;


--
-- Name: is_app_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_app_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.has_role(auth.uid(), 'admin'::app_role)
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_analyses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_analyses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    game_id uuid NOT NULL,
    content text NOT NULL,
    model text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: draw_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.draw_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    draw_date date NOT NULL,
    draw_number integer,
    main_numbers integer[] NOT NULL,
    special_numbers integer[],
    jackpot_amount numeric,
    is_jackpot_won boolean DEFAULT false,
    source text DEFAULT 'manual'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    draw_time time without time zone DEFAULT '00:00:00'::time without time zone,
    multiplier_value integer
);


--
-- Name: game_schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_schedules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    day_of_week integer NOT NULL,
    draw_time time without time zone NOT NULL,
    data_source text DEFAULT 'manual'::text NOT NULL,
    last_sync_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    interval_minutes integer,
    end_time time without time zone,
    CONSTRAINT game_schedules_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6)))
);


--
-- Name: game_stats_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_stats_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    snapshot_date date DEFAULT CURRENT_DATE NOT NULL,
    analysis_range text DEFAULT 'all'::text NOT NULL,
    frequency_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    hot_numbers integer[],
    cold_numbers integer[],
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: games; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.games (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    logo_url text,
    main_numbers_count integer NOT NULL,
    main_numbers_min integer DEFAULT 1 NOT NULL,
    main_numbers_max integer NOT NULL,
    special_numbers_count integer DEFAULT 0 NOT NULL,
    special_numbers_min integer,
    special_numbers_max integer,
    special_numbers_label text,
    is_active boolean DEFAULT true NOT NULL,
    color text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    has_jackpot boolean DEFAULT true NOT NULL,
    fixed_prize_amount numeric,
    default_ticket_cost numeric,
    jackpot_alert_threshold numeric,
    parent_game_id uuid,
    main_numbers_count_min integer,
    stake_multiplier_max integer,
    plus_cost numeric,
    draw_numbers_count integer,
    is_favorite boolean DEFAULT false NOT NULL
);


--
-- Name: generated_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.generated_sets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    user_id uuid NOT NULL,
    generation_mode text DEFAULT 'random'::text NOT NULL,
    main_numbers integer[] NOT NULL,
    special_numbers integer[],
    reasoning text,
    filters_used jsonb,
    is_favorite boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.imports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    user_id uuid NOT NULL,
    file_name text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    total_rows integer DEFAULT 0,
    imported_rows integer DEFAULT 0,
    error_rows integer DEFAULT 0,
    error_log jsonb,
    import_type text DEFAULT 'results'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone
);


--
-- Name: play_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.play_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    game_id uuid NOT NULL,
    numbers_played integer[] NOT NULL,
    special_numbers_played integer[],
    cost_per_play numeric DEFAULT 0 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    remaining_plays integer
);


--
-- Name: prize_tiers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prize_tiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    draw_result_id uuid NOT NULL,
    tier_name text NOT NULL,
    tier_level integer NOT NULL,
    winners_count integer DEFAULT 0 NOT NULL,
    prize_amount numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    region text DEFAULT 'PL'::text NOT NULL
);


--
-- Name: sync_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid,
    job_type text DEFAULT 'results'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    records_synced integer DEFAULT 0,
    error_message text,
    retry_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    date_range_start date,
    date_range_end date,
    records_found integer DEFAULT 0
);


--
-- Name: user_favorite_numbers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_favorite_numbers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    game_id uuid NOT NULL,
    label text DEFAULT 'Moje numery'::text NOT NULL,
    main_numbers integer[] NOT NULL,
    special_numbers integer[],
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_plays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_plays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    game_id uuid NOT NULL,
    draw_result_id uuid,
    play_date date DEFAULT CURRENT_DATE NOT NULL,
    cost numeric DEFAULT 0 NOT NULL,
    numbers_played integer[] NOT NULL,
    special_numbers_played integer[],
    winnings numeric DEFAULT 0 NOT NULL,
    tier_won text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    draw_time time without time zone
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL
);


--
-- Name: user_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text DEFAULT 'deposit'::text NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    game_id uuid,
    transaction_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ai_analyses ai_analyses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_analyses
    ADD CONSTRAINT ai_analyses_pkey PRIMARY KEY (id);


--
-- Name: app_settings app_settings_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_key_key UNIQUE (key);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);


--
-- Name: draw_results draw_results_game_date_time_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.draw_results
    ADD CONSTRAINT draw_results_game_date_time_unique UNIQUE (game_id, draw_date, draw_time);


--
-- Name: draw_results draw_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.draw_results
    ADD CONSTRAINT draw_results_pkey PRIMARY KEY (id);


--
-- Name: game_schedules game_schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_schedules
    ADD CONSTRAINT game_schedules_pkey PRIMARY KEY (id);


--
-- Name: game_stats_snapshots game_stats_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_stats_snapshots
    ADD CONSTRAINT game_stats_snapshots_pkey PRIMARY KEY (id);


--
-- Name: games games_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_pkey PRIMARY KEY (id);


--
-- Name: games games_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_slug_key UNIQUE (slug);


--
-- Name: generated_sets generated_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_sets
    ADD CONSTRAINT generated_sets_pkey PRIMARY KEY (id);


--
-- Name: imports imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imports
    ADD CONSTRAINT imports_pkey PRIMARY KEY (id);


--
-- Name: play_subscriptions play_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.play_subscriptions
    ADD CONSTRAINT play_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: prize_tiers prize_tiers_draw_tier_region_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prize_tiers
    ADD CONSTRAINT prize_tiers_draw_tier_region_unique UNIQUE (draw_result_id, tier_level, region);


--
-- Name: prize_tiers prize_tiers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prize_tiers
    ADD CONSTRAINT prize_tiers_pkey PRIMARY KEY (id);


--
-- Name: sync_jobs sync_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_jobs
    ADD CONSTRAINT sync_jobs_pkey PRIMARY KEY (id);


--
-- Name: user_favorite_numbers user_favorite_numbers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorite_numbers
    ADD CONSTRAINT user_favorite_numbers_pkey PRIMARY KEY (id);


--
-- Name: user_plays user_plays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_plays
    ADD CONSTRAINT user_plays_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: user_transactions user_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_transactions
    ADD CONSTRAINT user_transactions_pkey PRIMARY KEY (id);


--
-- Name: draw_results_game_date_time_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX draw_results_game_date_time_key ON public.draw_results USING btree (game_id, draw_date, COALESCE(draw_time, '00:00:00'::time without time zone));


--
-- Name: idx_ai_analyses_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_analyses_created ON public.ai_analyses USING btree (created_at DESC);


--
-- Name: idx_ai_analyses_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_analyses_game ON public.ai_analyses USING btree (game_id);


--
-- Name: idx_ai_analyses_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_analyses_user ON public.ai_analyses USING btree (user_id);


--
-- Name: idx_draw_results_game_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_draw_results_game_date ON public.draw_results USING btree (game_id, draw_date DESC);


--
-- Name: idx_generated_sets_game; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_generated_sets_game ON public.generated_sets USING btree (game_id, created_at DESC);


--
-- Name: idx_prize_tiers_draw_result_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_prize_tiers_draw_result_id ON public.prize_tiers USING btree (draw_result_id);


--
-- Name: app_settings update_app_settings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_app_settings_updated_at BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: draw_results update_draw_results_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_draw_results_updated_at BEFORE UPDATE ON public.draw_results FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: game_schedules update_game_schedules_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_game_schedules_updated_at BEFORE UPDATE ON public.game_schedules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: games update_games_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_games_updated_at BEFORE UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: ai_analyses ai_analyses_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_analyses
    ADD CONSTRAINT ai_analyses_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: draw_results draw_results_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.draw_results
    ADD CONSTRAINT draw_results_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: game_schedules game_schedules_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_schedules
    ADD CONSTRAINT game_schedules_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: game_stats_snapshots game_stats_snapshots_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_stats_snapshots
    ADD CONSTRAINT game_stats_snapshots_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: games games_parent_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_parent_game_id_fkey FOREIGN KEY (parent_game_id) REFERENCES public.games(id) ON DELETE SET NULL;


--
-- Name: generated_sets generated_sets_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_sets
    ADD CONSTRAINT generated_sets_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: generated_sets generated_sets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_sets
    ADD CONSTRAINT generated_sets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: imports imports_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imports
    ADD CONSTRAINT imports_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: imports imports_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imports
    ADD CONSTRAINT imports_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: play_subscriptions play_subscriptions_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.play_subscriptions
    ADD CONSTRAINT play_subscriptions_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: prize_tiers prize_tiers_draw_result_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prize_tiers
    ADD CONSTRAINT prize_tiers_draw_result_id_fkey FOREIGN KEY (draw_result_id) REFERENCES public.draw_results(id) ON DELETE CASCADE;


--
-- Name: sync_jobs sync_jobs_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_jobs
    ADD CONSTRAINT sync_jobs_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: user_favorite_numbers user_favorite_numbers_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorite_numbers
    ADD CONSTRAINT user_favorite_numbers_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: user_plays user_plays_draw_result_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_plays
    ADD CONSTRAINT user_plays_draw_result_id_fkey FOREIGN KEY (draw_result_id) REFERENCES public.draw_results(id) ON DELETE SET NULL;


--
-- Name: user_plays user_plays_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_plays
    ADD CONSTRAINT user_plays_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_transactions user_transactions_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_transactions
    ADD CONSTRAINT user_transactions_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE SET NULL;


--
-- Name: app_settings Admin can delete app_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete app_settings" ON public.app_settings FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: draw_results Admin can delete draw_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete draw_results" ON public.draw_results FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: game_schedules Admin can delete game_schedules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete game_schedules" ON public.game_schedules FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: game_stats_snapshots Admin can delete game_stats_snapshots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete game_stats_snapshots" ON public.game_stats_snapshots FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: games Admin can delete games; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete games" ON public.games FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: prize_tiers Admin can delete prize_tiers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete prize_tiers" ON public.prize_tiers FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: sync_jobs Admin can delete sync_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can delete sync_jobs" ON public.sync_jobs FOR DELETE TO authenticated USING (public.is_app_admin());


--
-- Name: app_settings Admin can insert app_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert app_settings" ON public.app_settings FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: draw_results Admin can insert draw_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert draw_results" ON public.draw_results FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: game_schedules Admin can insert game_schedules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert game_schedules" ON public.game_schedules FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: game_stats_snapshots Admin can insert game_stats_snapshots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert game_stats_snapshots" ON public.game_stats_snapshots FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: games Admin can insert games; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert games" ON public.games FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: prize_tiers Admin can insert prize_tiers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert prize_tiers" ON public.prize_tiers FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: sync_jobs Admin can insert sync_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can insert sync_jobs" ON public.sync_jobs FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());


--
-- Name: sync_jobs Admin can read sync_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can read sync_jobs" ON public.sync_jobs FOR SELECT TO authenticated USING (public.is_app_admin());


--
-- Name: app_settings Admin can update app_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update app_settings" ON public.app_settings FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: draw_results Admin can update draw_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update draw_results" ON public.draw_results FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: game_schedules Admin can update game_schedules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update game_schedules" ON public.game_schedules FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: game_stats_snapshots Admin can update game_stats_snapshots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update game_stats_snapshots" ON public.game_stats_snapshots FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: games Admin can update games; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update games" ON public.games FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: prize_tiers Admin can update prize_tiers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update prize_tiers" ON public.prize_tiers FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: sync_jobs Admin can update sync_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin can update sync_jobs" ON public.sync_jobs FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());


--
-- Name: user_roles Admins can manage roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage roles" ON public.user_roles TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));


--
-- Name: draw_results Authenticated can read draw_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated can read draw_results" ON public.draw_results FOR SELECT TO authenticated USING (true);


--
-- Name: game_schedules Authenticated can read game_schedules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated can read game_schedules" ON public.game_schedules FOR SELECT TO authenticated USING (true);


--
-- Name: game_stats_snapshots Authenticated can read game_stats_snapshots; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated can read game_stats_snapshots" ON public.game_stats_snapshots FOR SELECT TO authenticated USING (true);


--
-- Name: games Authenticated can read games; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated can read games" ON public.games FOR SELECT TO authenticated USING (true);


--
-- Name: prize_tiers Authenticated can read prize_tiers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated can read prize_tiers" ON public.prize_tiers FOR SELECT TO authenticated USING (true);


--
-- Name: app_settings Authenticated users can read app_settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can read app_settings" ON public.app_settings FOR SELECT TO authenticated USING (true);


--
-- Name: ai_analyses Users can delete own analyses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own analyses" ON public.ai_analyses FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_favorite_numbers Users can delete own favorite numbers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own favorite numbers" ON public.user_favorite_numbers FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: generated_sets Users can delete own generated sets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own generated sets" ON public.generated_sets FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: imports Users can delete own imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own imports" ON public.imports FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_plays Users can delete own plays; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own plays" ON public.user_plays FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: play_subscriptions Users can delete own subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own subscriptions" ON public.play_subscriptions FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_transactions Users can delete own transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own transactions" ON public.user_transactions FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: ai_analyses Users can insert own analyses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own analyses" ON public.ai_analyses FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_favorite_numbers Users can insert own favorite numbers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own favorite numbers" ON public.user_favorite_numbers FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: generated_sets Users can insert own generated sets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own generated sets" ON public.generated_sets FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: imports Users can insert own imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own imports" ON public.imports FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_plays Users can insert own plays; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own plays" ON public.user_plays FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: play_subscriptions Users can insert own subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own subscriptions" ON public.play_subscriptions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_transactions Users can insert own transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own transactions" ON public.user_transactions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_roles Users can read own roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own roles" ON public.user_roles FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_favorite_numbers Users can update own favorite numbers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own favorite numbers" ON public.user_favorite_numbers FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: generated_sets Users can update own generated sets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own generated sets" ON public.generated_sets FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: imports Users can update own imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own imports" ON public.imports FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_plays Users can update own plays; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own plays" ON public.user_plays FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: play_subscriptions Users can update own subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own subscriptions" ON public.play_subscriptions FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: user_transactions Users can update own transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own transactions" ON public.user_transactions FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: ai_analyses Users can view own analyses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own analyses" ON public.ai_analyses FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_favorite_numbers Users can view own favorite numbers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own favorite numbers" ON public.user_favorite_numbers FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: generated_sets Users can view own generated sets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own generated sets" ON public.generated_sets FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: imports Users can view own imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own imports" ON public.imports FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_plays Users can view own plays; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own plays" ON public.user_plays FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: play_subscriptions Users can view own subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own subscriptions" ON public.play_subscriptions FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: user_transactions Users can view own transactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own transactions" ON public.user_transactions FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: ai_analyses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_analyses ENABLE ROW LEVEL SECURITY;

--
-- Name: app_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: draw_results; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.draw_results ENABLE ROW LEVEL SECURITY;

--
-- Name: game_schedules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_schedules ENABLE ROW LEVEL SECURITY;

--
-- Name: game_stats_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_stats_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: games; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

--
-- Name: generated_sets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.generated_sets ENABLE ROW LEVEL SECURITY;

--
-- Name: imports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.imports ENABLE ROW LEVEL SECURITY;

--
-- Name: play_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.play_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: prize_tiers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.prize_tiers ENABLE ROW LEVEL SECURITY;

--
-- Name: sync_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: user_favorite_numbers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_favorite_numbers ENABLE ROW LEVEL SECURITY;

--
-- Name: user_plays; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_plays ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: user_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_transactions ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict M6AuyJnK3LNfSFnVexku8rS77RA2C5WxMYGmic6sobgFLmYKrctucdVSz4y7XcJ

