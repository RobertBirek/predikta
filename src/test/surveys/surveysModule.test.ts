import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("surveys module contracts", () => {
  const mainSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260610100000_surveys_module.sql"),
    "utf8",
  );
  const userSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260610110000_surveys_user_module.sql"),
    "utf8",
  );
  const emailSql = readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/20260610120000_surveys_email_templates.sql"),
    "utf8",
  );
  const routeConfig = readFileSync(
    path.resolve(process.cwd(), "src/features/routing/route-config.ts"),
    "utf8",
  );
  const appRouteConfig = readFileSync(
    path.resolve(process.cwd(), "src/features/routing/app-route-config.ts"),
    "utf8",
  );
  const modulesConfig = readFileSync(
    path.resolve(process.cwd(), "src/config/modules.ts"),
    "utf8",
  );
  const appTsx = readFileSync(
    path.resolve(process.cwd(), "src/App.tsx"),
    "utf8",
  );

  describe("tables and schema", () => {
    it("creates surveys table with all required columns", () => {
      expect(mainSql).toContain("CREATE TABLE IF NOT EXISTS public.surveys");
      expect(mainSql).toContain("id uuid PRIMARY KEY DEFAULT gen_random_uuid()");
      expect(mainSql).toContain("title text NOT NULL");
      expect(mainSql).toContain("description text NOT NULL DEFAULT ''");
      expect(mainSql).toContain("is_active boolean NOT NULL DEFAULT false");
      expect(mainSql).toContain("starts_at timestamptz");
      expect(mainSql).toContain("ends_at timestamptz");
      expect(mainSql).toContain("created_by uuid REFERENCES auth.users");
    });

    it("creates survey_questions table with question_type enum", () => {
      expect(mainSql).toContain("CREATE TABLE IF NOT EXISTS public.survey_questions");
      expect(mainSql).toContain("question_type public.survey_question_type NOT NULL DEFAULT 'text'");
      expect(mainSql).toContain("options jsonb DEFAULT '[]'::jsonb");
      expect(mainSql).toContain("sort_order integer NOT NULL DEFAULT 0");
      expect(mainSql).toContain("required boolean NOT NULL DEFAULT true");
    });

    it("creates survey_responses table with UNIQUE constraint per user", () => {
      expect(mainSql).toContain("CREATE TABLE IF NOT EXISTS public.survey_responses");
      expect(mainSql).toContain("user_id uuid NOT NULL REFERENCES auth.users(id)");
      expect(mainSql).toContain("CONSTRAINT survey_responses_unique_per_user UNIQUE (survey_id, user_id)");
    });

    it("creates survey_answers table", () => {
      expect(mainSql).toContain("CREATE TABLE IF NOT EXISTS public.survey_answers");
      expect(mainSql).toContain("answer_text text");
      expect(mainSql).toContain("answer_options jsonb");
      expect(mainSql).toContain("rating_value integer CHECK");
      expect(mainSql).toContain("CONSTRAINT survey_answers_unique_per_question UNIQUE (response_id, question_id)");
    });

    it("creates survey_question_type enum with all 4 types", () => {
      expect(mainSql).toContain("CREATE TYPE public.survey_question_type AS ENUM ('text', 'single_choice', 'multiple_choice', 'rating')");
    });
  });

  describe("RLS", () => {
    it("enables RLS on all 4 tables", () => {
      expect(mainSql).toContain("ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY");
      expect(mainSql).toContain("ALTER TABLE public.survey_questions ENABLE ROW LEVEL SECURITY");
      expect(mainSql).toContain("ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY");
      expect(mainSql).toContain("ALTER TABLE public.survey_answers ENABLE ROW LEVEL SECURITY");
    });

    it("protects surveys with owner-based and admin policies", () => {
      expect(mainSql).toContain("is_active = true");
      expect(mainSql).toContain("public.has_permission(auth.uid(), 'surveys.read')");
      expect(mainSql).toContain("public.has_permission(auth.uid(), 'surveys.manage')");
    });

    it("prevents duplicate survey responses via RLS", () => {
      expect(mainSql).toContain("AND NOT EXISTS (SELECT 1 FROM public.survey_responses sr WHERE sr.survey_id = survey_id AND sr.user_id = auth.uid())");
    });
  });

  describe("permissions", () => {
    it("defines surveys.read and surveys.manage", () => {
      expect(mainSql).toContain("'surveys.read'");
      expect(mainSql).toContain("'surveys.manage'");
    });

    it("grants permissions to admin and super_admin", () => {
      expect(mainSql).toContain("'admin'::public.app_role");
      expect(mainSql).toContain("'super_admin'::public.app_role");
      expect(mainSql).toContain("ON CONFLICT (role, permission_id) DO NOTHING");
    });
  });

  describe("system modules", () => {
    it("registers surveys_admin module in main migration", () => {
      expect(mainSql).toContain("'surveys_admin'");
      expect(mainSql).toContain("'/admin/settings/surveys'");
    });

    it("registers surveys (user) module in user migration", () => {
      expect(userSql).toContain("'surveys'");
      expect(userSql).toContain("'/surveys'");
    });
  });

  describe("RPC functions", () => {
    it("defines list_surveys_with_stats for admin", () => {
      expect(mainSql).toContain("CREATE OR REPLACE FUNCTION public.list_surveys_with_stats");
      expect(mainSql).toContain("REVOKE ALL ON FUNCTION public.list_surveys_with_stats");
      expect(mainSql).toContain("GRANT EXECUTE ON FUNCTION public.list_surveys_with_stats(integer) TO authenticated");
    });

    it("defines get_survey_results for admin", () => {
      expect(mainSql).toContain("CREATE OR REPLACE FUNCTION public.get_survey_results");
    });

    it("defines export_survey_csv for admin", () => {
      expect(mainSql).toContain("CREATE OR REPLACE FUNCTION public.export_survey_csv");
    });

    it("defines get_user_survey_response for user", () => {
      expect(mainSql).toContain("CREATE OR REPLACE FUNCTION public.get_user_survey_response");
    });

    it("defines submit_survey RPC in user migration", () => {
      expect(userSql).toContain("CREATE OR REPLACE FUNCTION public.submit_survey");
      expect(userSql).toContain("_survey_id uuid");
      expect(userSql).toContain("_answers jsonb");
      expect(userSql).toContain("RAISE EXCEPTION 'Już odpowiedziałeś na tę ankietę'");
    });
  });

  describe("email templates", () => {
    it("creates survey_new template", () => {
      expect(emailSql).toContain("'survey_new'");
      expect(emailSql).toContain("'[Ankiety] Nowa ankieta: {{title}}'");
    });

    it("uses ON CONFLICT DO NOTHING for idempotency", () => {
      expect(emailSql).toContain("ON CONFLICT (code) DO NOTHING");
    });
  });

  describe("frontend integration", () => {
    it("registers surveys permissions in route-config.ts", () => {
      expect(routeConfig).toContain("'surveys.read'");
      expect(routeConfig).toContain("'surveys.manage'");
    });

    it("adds user route /surveys in app-route-config.ts", () => {
      expect(appRouteConfig).toContain("path: '/surveys'");
      expect(appRouteConfig).toContain("moduleKey: 'surveys'");
    });

    it("adds admin route /admin/settings/surveys in route-config.ts", () => {
      expect(routeConfig).toContain("path: '/admin/settings/surveys'");
      expect(routeConfig).toContain("moduleKey: 'surveys_admin'");
    });

    it("adds survey plugin keys in modules.ts", () => {
      expect(modulesConfig).toContain("'surveys_admin'");
      expect(modulesConfig).toContain("'surveys'");
    });

    it("lazy-loads SurveysPage in App.tsx", () => {
      expect(appTsx).toContain("SurveysPage = lazy(() => import");
    });

    it("lazy-loads SurveysSettingsPage in App.tsx", () => {
      expect(appTsx).toContain("SurveysSettingsPage = lazy(() => import");
    });

    it("routes /surveys in user area", () => {
      expect(appTsx).toContain('path="/surveys"');
    });

    it("routes /admin/settings/surveys in admin area", () => {
      expect(appTsx).toContain("path=\"surveys\"");
    });
  });
});

