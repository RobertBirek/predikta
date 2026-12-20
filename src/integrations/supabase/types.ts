export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.8";
  };
  public: {
    Tables: {
      ad_placements: {
        Row: {
          adsense_slot: string;
          code: string;
          custom_html: string;
          id: string;
          is_enabled: boolean;
          mode: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          adsense_slot?: string;
          code: string;
          custom_html?: string;
          id?: string;
          is_enabled?: boolean;
          mode?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          adsense_slot?: string;
          code?: string;
          custom_html?: string;
          id?: string;
          is_enabled?: boolean;
          mode?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ad_settings: {
        Row: {
          adsense_client: string;
          created_at: string;
          hide_for_entitlement: string;
          id: string;
          is_enabled: boolean;
          landing_injection_interval: number | null;
          updated_at: string;
        };
        Insert: {
          adsense_client?: string;
          created_at?: string;
          hide_for_entitlement?: string;
          id?: string;
          is_enabled?: boolean;
          landing_injection_interval?: number | null;
          updated_at?: string;
        };
        Update: {
          adsense_client?: string;
          created_at?: string;
          hide_for_entitlement?: string;
          id?: string;
          is_enabled?: boolean;
          landing_injection_interval?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      admin_notifications: {
        Row: {
          created_at: string;
          id: string;
          is_read: boolean;
          link: string | null;
          message: string | null;
          title: string;
          type: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          link?: string | null;
          message?: string | null;
          title: string;
          type: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          link?: string | null;
          message?: string | null;
          title?: string;
          type?: string;
        };
        Relationships: [];
      };
      ai_attempts: {
        Row: {
          fallback_reason: string | null;
          feature: string;
          id: string;
          model_id: string;
          outcome: string | null;
          price_quote: Json | null;
          provider_id: string;
          reserved: number;
          started_at: string;
          usage_id: string | null;
        };
        Insert: {
          fallback_reason?: string | null;
          feature: string;
          id?: string;
          model_id: string;
          outcome?: string | null;
          price_quote?: Json | null;
          provider_id: string;
          reserved?: number;
          started_at?: string;
          usage_id?: string | null;
        };
        Update: {
          fallback_reason?: string | null;
          feature?: string;
          id?: string;
          model_id?: string;
          outcome?: string | null;
          price_quote?: Json | null;
          provider_id?: string;
          reserved?: number;
          started_at?: string;
          usage_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_attempts_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_attempts_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_attempts_usage_id_fkey";
            columns: ["usage_id"];
            isOneToOne: false;
            referencedRelation: "ai_model_usage";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_model_pricing: {
        Row: {
          created_at: string;
          currency: string;
          fx_rate: number | null;
          fx_rate_date: string | null;
          id: string;
          model_id: string;
          price: number;
          price_pln: number | null;
          provider_id: string;
          raw_pricing: Json;
          source: string;
          source_url: string | null;
          unit_type: string;
          updated_at: string;
          valid_from: string;
          valid_to: string | null;
        };
        Insert: {
          created_at?: string;
          currency?: string;
          fx_rate?: number | null;
          fx_rate_date?: string | null;
          id?: string;
          model_id: string;
          price?: number;
          price_pln?: number | null;
          provider_id: string;
          raw_pricing?: Json;
          source?: string;
          source_url?: string | null;
          unit_type: string;
          updated_at?: string;
          valid_from?: string;
          valid_to?: string | null;
        };
        Update: {
          created_at?: string;
          currency?: string;
          fx_rate?: number | null;
          fx_rate_date?: string | null;
          id?: string;
          model_id?: string;
          price?: number;
          price_pln?: number | null;
          provider_id?: string;
          raw_pricing?: Json;
          source?: string;
          source_url?: string | null;
          unit_type?: string;
          updated_at?: string;
          valid_from?: string;
          valid_to?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_pricing_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_pricing_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_model_registry: {
        Row: {
          category: string;
          created_at: string;
          created_by: string | null;
          display_name: string;
          id: string;
          is_enabled: boolean;
          notes: string | null;
          params: Json;
          priority: number;
          provider_id: string;
          source_model_id: string;
          updated_at: string;
        };
        Insert: {
          category: string;
          created_at?: string;
          created_by?: string | null;
          display_name?: string;
          id?: string;
          is_enabled?: boolean;
          notes?: string | null;
          params?: Json;
          priority?: number;
          provider_id: string;
          source_model_id: string;
          updated_at?: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          created_by?: string | null;
          display_name?: string;
          id?: string;
          is_enabled?: boolean;
          notes?: string | null;
          params?: Json;
          priority?: number;
          provider_id?: string;
          source_model_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_registry_model_fk";
            columns: ["provider_id", "source_model_id"];
            isOneToOne: false;
            referencedRelation: "ai_provider_models";
            referencedColumns: ["provider_id", "model_id"];
          },
          {
            foreignKeyName: "ai_model_registry_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_registry_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_model_usage: {
        Row: {
          cached_input_tokens: number;
          category: string | null;
          cost_native: number;
          cost_pln: number;
          created_at: string;
          credits_used: number;
          currency: string | null;
          external_ref: string | null;
          fx_rate: number | null;
          id: string;
          input_tokens: number;
          model_id: string;
          occurred_at: string;
          output_tokens: number;
          provider_id: string;
          registered_model_id: string | null;
          requests: number;
          source: string;
        };
        Insert: {
          cached_input_tokens?: number;
          category?: string | null;
          cost_native?: number;
          cost_pln?: number;
          created_at?: string;
          credits_used?: number;
          currency?: string | null;
          external_ref?: string | null;
          fx_rate?: number | null;
          id?: string;
          input_tokens?: number;
          model_id: string;
          occurred_at?: string;
          output_tokens?: number;
          provider_id: string;
          registered_model_id?: string | null;
          requests?: number;
          source?: string;
        };
        Update: {
          cached_input_tokens?: number;
          category?: string | null;
          cost_native?: number;
          cost_pln?: number;
          created_at?: string;
          credits_used?: number;
          currency?: string | null;
          external_ref?: string | null;
          fx_rate?: number | null;
          id?: string;
          input_tokens?: number;
          model_id?: string;
          occurred_at?: string;
          output_tokens?: number;
          provider_id?: string;
          registered_model_id?: string | null;
          requests?: number;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_usage_registered_model_id_fkey";
            columns: ["registered_model_id"];
            isOneToOne: false;
            referencedRelation: "ai_model_registry";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_provider_budgets: {
        Row: {
          budget_amount: number | null;
          budget_amount_pln: number | null;
          currency: string;
          current_usage_amount: number;
          current_usage_pln: number;
          hard_limit_enabled: boolean;
          id: string;
          period: string;
          period_ends_at: string | null;
          period_started_at: string | null;
          provider_id: string;
          updated_at: string;
          warning_threshold_percent: number;
        };
        Insert: {
          budget_amount?: number | null;
          budget_amount_pln?: number | null;
          currency?: string;
          current_usage_amount?: number;
          current_usage_pln?: number;
          hard_limit_enabled?: boolean;
          id?: string;
          period?: string;
          period_ends_at?: string | null;
          period_started_at?: string | null;
          provider_id: string;
          updated_at?: string;
          warning_threshold_percent?: number;
        };
        Update: {
          budget_amount?: number | null;
          budget_amount_pln?: number | null;
          currency?: string;
          current_usage_amount?: number;
          current_usage_pln?: number;
          hard_limit_enabled?: boolean;
          id?: string;
          period?: string;
          period_ends_at?: string | null;
          period_started_at?: string | null;
          provider_id?: string;
          updated_at?: string;
          warning_threshold_percent?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ai_provider_budgets_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_provider_budgets_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_provider_models: {
        Row: {
          cache_supported: boolean;
          capabilities: Json;
          categories: Json;
          context_window: number | null;
          created_at: string;
          display_name: string;
          first_seen_at: string;
          id: string;
          input_modalities: Json;
          is_available: boolean;
          is_default: boolean;
          knowledge_cutoff: string | null;
          last_seen_at: string;
          lifecycle_status: string;
          max_output_tokens: number | null;
          modalities: Json;
          model_id: string;
          output_modalities: Json;
          provider_id: string;
          raw_metadata: Json;
          reasoning_supported: boolean;
          reasoning_token_support: boolean;
          speed_tier: string | null;
          supports_json: boolean;
          supports_tools: boolean;
          supports_vision: boolean;
          updated_at: string;
        };
        Insert: {
          cache_supported?: boolean;
          capabilities?: Json;
          categories?: Json;
          context_window?: number | null;
          created_at?: string;
          display_name?: string;
          first_seen_at?: string;
          id?: string;
          input_modalities?: Json;
          is_available?: boolean;
          is_default?: boolean;
          knowledge_cutoff?: string | null;
          last_seen_at?: string;
          lifecycle_status?: string;
          max_output_tokens?: number | null;
          modalities?: Json;
          model_id: string;
          output_modalities?: Json;
          provider_id: string;
          raw_metadata?: Json;
          reasoning_supported?: boolean;
          reasoning_token_support?: boolean;
          speed_tier?: string | null;
          supports_json?: boolean;
          supports_tools?: boolean;
          supports_vision?: boolean;
          updated_at?: string;
        };
        Update: {
          cache_supported?: boolean;
          capabilities?: Json;
          categories?: Json;
          context_window?: number | null;
          created_at?: string;
          display_name?: string;
          first_seen_at?: string;
          id?: string;
          input_modalities?: Json;
          is_available?: boolean;
          is_default?: boolean;
          knowledge_cutoff?: string | null;
          last_seen_at?: string;
          lifecycle_status?: string;
          max_output_tokens?: number | null;
          modalities?: Json;
          model_id?: string;
          output_modalities?: Json;
          provider_id?: string;
          raw_metadata?: Json;
          reasoning_supported?: boolean;
          reasoning_token_support?: boolean;
          speed_tier?: string | null;
          supports_json?: boolean;
          supports_tools?: boolean;
          supports_vision?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_provider_models_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_provider_models_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_provider_sync_jobs: {
        Row: {
          created_at: string;
          created_by: string | null;
          error_code: string | null;
          error_message: string | null;
          finished_at: string | null;
          id: string;
          job_type: string;
          provider_id: string | null;
          result: Json;
          started_at: string | null;
          status: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          finished_at?: string | null;
          id?: string;
          job_type: string;
          provider_id?: string | null;
          result?: Json;
          started_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          finished_at?: string | null;
          id?: string;
          job_type?: string;
          provider_id?: string | null;
          result?: Json;
          started_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_provider_sync_jobs_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_provider_sync_jobs_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_provider_usage_snapshots: {
        Row: {
          captured_at: string;
          credits_used: number | null;
          currency: string | null;
          id: string;
          input_tokens: number;
          output_tokens: number;
          provider_id: string;
          raw_usage: Json;
          requests_count: number;
          source: string;
          total_usage_amount: number | null;
          total_usage_pln: number | null;
        };
        Insert: {
          captured_at?: string;
          credits_used?: number | null;
          currency?: string | null;
          id?: string;
          input_tokens?: number;
          output_tokens?: number;
          provider_id: string;
          raw_usage?: Json;
          requests_count?: number;
          source: string;
          total_usage_amount?: number | null;
          total_usage_pln?: number | null;
        };
        Update: {
          captured_at?: string;
          credits_used?: number | null;
          currency?: string | null;
          id?: string;
          input_tokens?: number;
          output_tokens?: number;
          provider_id?: string;
          raw_usage?: Json;
          requests_count?: number;
          source?: string;
          total_usage_amount?: number | null;
          total_usage_pln?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_provider_usage_snapshots_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_provider_usage_snapshots_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_providers: {
        Row: {
          azure_deployment_name: string | null;
          base_url: string | null;
          billing_mode: string;
          config: Json;
          created_at: string;
          created_by: string | null;
          default_currency: string;
          description: string;
          id: string;
          is_enabled: boolean;
          last_connection_checked_at: string | null;
          last_connection_error: string | null;
          last_connection_status: string | null;
          last_failure_at: string | null;
          last_models_sync_at: string | null;
          last_pricing_sync_at: string | null;
          last_success_at: string | null;
          name: string;
          organization_id: string | null;
          project_id: string | null;
          provider_type: string;
          region: string | null;
          secret_ref: string | null;
          status: string;
          updated_at: string;
          workspace_id: string | null;
        };
        Insert: {
          azure_deployment_name?: string | null;
          base_url?: string | null;
          billing_mode?: string;
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          default_currency?: string;
          description?: string;
          id?: string;
          is_enabled?: boolean;
          last_connection_checked_at?: string | null;
          last_connection_error?: string | null;
          last_connection_status?: string | null;
          last_failure_at?: string | null;
          last_models_sync_at?: string | null;
          last_pricing_sync_at?: string | null;
          last_success_at?: string | null;
          name: string;
          organization_id?: string | null;
          project_id?: string | null;
          provider_type: string;
          region?: string | null;
          secret_ref?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string | null;
        };
        Update: {
          azure_deployment_name?: string | null;
          base_url?: string | null;
          billing_mode?: string;
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          default_currency?: string;
          description?: string;
          id?: string;
          is_enabled?: boolean;
          last_connection_checked_at?: string | null;
          last_connection_error?: string | null;
          last_connection_status?: string | null;
          last_failure_at?: string | null;
          last_models_sync_at?: string | null;
          last_pricing_sync_at?: string | null;
          last_success_at?: string | null;
          name?: string;
          organization_id?: string | null;
          project_id?: string | null;
          provider_type?: string;
          region?: string | null;
          secret_ref?: string | null;
          status?: string;
          updated_at?: string;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      ai_request_keys: {
        Row: {
          expires_at: string;
          fingerprint: string;
        };
        Insert: {
          expires_at: string;
          fingerprint: string;
        };
        Update: {
          expires_at?: string;
          fingerprint?: string;
        };
        Relationships: [];
      };
      analytics_settings: {
        Row: {
          ga_id: string | null;
          gtm_id: string | null;
          id: boolean;
          updated_at: string;
        };
        Insert: {
          ga_id?: string | null;
          gtm_id?: string | null;
          id?: boolean;
          updated_at?: string;
        };
        Update: {
          ga_id?: string | null;
          gtm_id?: string | null;
          id?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      announcement_bar: {
        Row: {
          background_color: string | null;
          created_at: string;
          enabled: boolean;
          id: boolean;
          link_text: string | null;
          link_url: string | null;
          text: string | null;
          text_color: string | null;
          updated_at: string;
        };
        Insert: {
          background_color?: string | null;
          created_at?: string;
          enabled?: boolean;
          id?: boolean;
          link_text?: string | null;
          link_url?: string | null;
          text?: string | null;
          text_color?: string | null;
          updated_at?: string;
        };
        Update: {
          background_color?: string | null;
          created_at?: string;
          enabled?: boolean;
          id?: boolean;
          link_text?: string | null;
          link_url?: string | null;
          text?: string | null;
          text_color?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      announcement_dismissals: {
        Row: {
          announcement_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          announcement_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          announcement_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcement_dismissals_announcement_id_fkey";
            columns: ["announcement_id"];
            isOneToOne: false;
            referencedRelation: "announcements";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          audience: Database["public"]["Enums"]["announcement_audience"];
          body: string;
          created_at: string;
          created_by: string | null;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          severity: Database["public"]["Enums"]["announcement_severity"];
          starts_at: string | null;
          target_group_ids: string[];
          target_roles: Database["public"]["Enums"]["app_role"][];
          title: string;
          updated_at: string;
        };
        Insert: {
          audience?: Database["public"]["Enums"]["announcement_audience"];
          body?: string;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          severity?: Database["public"]["Enums"]["announcement_severity"];
          starts_at?: string | null;
          target_group_ids?: string[];
          target_roles?: Database["public"]["Enums"]["app_role"][];
          title: string;
          updated_at?: string;
        };
        Update: {
          audience?: Database["public"]["Enums"]["announcement_audience"];
          body?: string;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          severity?: Database["public"]["Enums"]["announcement_severity"];
          starts_at?: string | null;
          target_group_ids?: string[];
          target_roles?: Database["public"]["Enums"]["app_role"][];
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      api_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          name: string;
          owner_user_id: string;
          revoked_at: string | null;
          scopes: string[];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          name: string;
          owner_user_id: string;
          revoked_at?: string | null;
          scopes?: string[];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          name?: string;
          owner_user_id?: string;
          revoked_at?: string | null;
          scopes?: string[];
          updated_at?: string;
        };
        Relationships: [];
      };
      app_releases: {
        Row: {
          app_version: string;
          backup_format_version: string;
          created_at: string;
          db_schema_version: string;
          git_commit: string | null;
          id: string;
        };
        Insert: {
          app_version: string;
          backup_format_version: string;
          created_at?: string;
          db_schema_version: string;
          git_commit?: string | null;
          id?: string;
        };
        Update: {
          app_version?: string;
          backup_format_version?: string;
          created_at?: string;
          db_schema_version?: string;
          git_commit?: string | null;
          id?: string;
        };
        Relationships: [];
      };
      app_settings: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          key: string;
          updated_at: string;
          value: Json;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          key: string;
          updated_at?: string;
          value?: Json;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          key?: string;
          updated_at?: string;
          value?: Json;
        };
        Relationships: [];
      };
      app_setup_config: {
        Row: {
          created_at: string;
          db_type: string;
          external_db_name: string | null;
          external_host: string | null;
          external_port: number | null;
          id: string;
          initialized_at: string | null;
          is_initialized: boolean;
          supabase_url: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          db_type?: string;
          external_db_name?: string | null;
          external_host?: string | null;
          external_port?: number | null;
          id?: string;
          initialized_at?: string | null;
          is_initialized?: boolean;
          supabase_url?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          db_type?: string;
          external_db_name?: string | null;
          external_host?: string | null;
          external_port?: number | null;
          id?: string;
          initialized_at?: string | null;
          is_initialized?: boolean;
          supabase_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          action: string;
          created_at: string;
          details: Json | null;
          entity_id: string | null;
          entity_type: string | null;
          id: string;
          ip_address: unknown;
          user_id: string | null;
        };
        Insert: {
          action: string;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          ip_address?: unknown;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_type?: string | null;
          id?: string;
          ip_address?: unknown;
          user_id?: string | null;
        };
        Relationships: [];
      };
      auth_providers: {
        Row: {
          config: Json;
          created_at: string;
          display_order: number;
          id: string;
          is_enabled: boolean;
          provider_name: string;
          provider_type: string;
          updated_at: string;
        };
        Insert: {
          config?: Json;
          created_at?: string;
          display_order?: number;
          id?: string;
          is_enabled?: boolean;
          provider_name: string;
          provider_type: string;
          updated_at?: string;
        };
        Update: {
          config?: Json;
          created_at?: string;
          display_order?: number;
          id?: string;
          is_enabled?: boolean;
          provider_name?: string;
          provider_type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      auto_reply_templates: {
        Row: {
          body: string | null;
          id: boolean;
          is_active: boolean;
          subject: string | null;
        };
        Insert: {
          body?: string | null;
          id?: boolean;
          is_active?: boolean;
          subject?: string | null;
        };
        Update: {
          body?: string | null;
          id?: boolean;
          is_active?: boolean;
          subject?: string | null;
        };
        Relationships: [];
      };
      backup_catalog: {
        Row: {
          app_version: string;
          backup_key: string;
          backup_type: string;
          checksum_sha256: string | null;
          created_at: string;
          created_by: string | null;
          db_schema_version: string;
          deletion_lease_until: string | null;
          deletion_token: string | null;
          id: string;
          includes_data: boolean;
          includes_roles: boolean;
          includes_schema: boolean;
          includes_storage: boolean;
          is_default_template: boolean;
          label: string;
          manifest_json: Json;
          size_bytes: number | null;
          source_kind: string;
          storage_path: string;
        };
        Insert: {
          app_version: string;
          backup_key: string;
          backup_type?: string;
          checksum_sha256?: string | null;
          created_at?: string;
          created_by?: string | null;
          db_schema_version: string;
          deletion_lease_until?: string | null;
          deletion_token?: string | null;
          id?: string;
          includes_data?: boolean;
          includes_roles?: boolean;
          includes_schema?: boolean;
          includes_storage?: boolean;
          is_default_template?: boolean;
          label: string;
          manifest_json?: Json;
          size_bytes?: number | null;
          source_kind: string;
          storage_path: string;
        };
        Update: {
          app_version?: string;
          backup_key?: string;
          backup_type?: string;
          checksum_sha256?: string | null;
          created_at?: string;
          created_by?: string | null;
          db_schema_version?: string;
          deletion_lease_until?: string | null;
          deletion_token?: string | null;
          id?: string;
          includes_data?: boolean;
          includes_roles?: boolean;
          includes_schema?: boolean;
          includes_storage?: boolean;
          is_default_template?: boolean;
          label?: string;
          manifest_json?: Json;
          size_bytes?: number | null;
          source_kind?: string;
          storage_path?: string;
        };
        Relationships: [];
      };
      blog_categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      blog_post_tags: {
        Row: {
          post_id: string;
          tag_id: string;
        };
        Insert: {
          post_id: string;
          tag_id: string;
        };
        Update: {
          post_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blog_post_tags_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "blog_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blog_post_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "blog_tags";
            referencedColumns: ["id"];
          },
        ];
      };
      blog_posts: {
        Row: {
          author: string | null;
          category_id: string | null;
          content: string;
          created_at: string;
          excerpt: string | null;
          featured_image: string | null;
          id: string;
          is_published: boolean;
          published_at: string | null;
          slug: string;
          title: string;
          translations: Json | null;
          updated_at: string;
        };
        Insert: {
          author?: string | null;
          category_id?: string | null;
          content?: string;
          created_at?: string;
          excerpt?: string | null;
          featured_image?: string | null;
          id?: string;
          is_published?: boolean;
          published_at?: string | null;
          slug: string;
          title: string;
          translations?: Json | null;
          updated_at?: string;
        };
        Update: {
          author?: string | null;
          category_id?: string | null;
          content?: string;
          created_at?: string;
          excerpt?: string | null;
          featured_image?: string | null;
          id?: string;
          is_published?: boolean;
          published_at?: string | null;
          slug?: string;
          title?: string;
          translations?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blog_posts_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "blog_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      blog_tags: {
        Row: {
          id: string;
          name: string;
          slug: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      branding_settings: {
        Row: {
          app_description: string | null;
          app_name: string;
          background_color: string | null;
          border_color: string | null;
          border_radius: string | null;
          box_shadow: string | null;
          box_shadow_color: string | null;
          chart_1_color: string | null;
          chart_2_color: string | null;
          chart_3_color: string | null;
          chart_4_color: string | null;
          chart_5_color: string | null;
          created_at: string;
          custom_css: string | null;
          dark_background_color: string | null;
          dark_border_color: string | null;
          dark_box_shadow_color: string | null;
          dark_chart_1_color: string | null;
          dark_chart_2_color: string | null;
          dark_chart_3_color: string | null;
          dark_chart_4_color: string | null;
          dark_chart_5_color: string | null;
          dark_destructive_color: string | null;
          dark_foreground_color: string | null;
          dark_muted_color: string | null;
          dark_primary_color: string | null;
          dark_secondary_color: string | null;
          dark_sidebar_active_color: string | null;
          dark_sidebar_color: string | null;
          dark_sidebar_foreground_active_color: string | null;
          dark_sidebar_foreground_color: string | null;
          dark_sidebar_foreground_hover_color: string | null;
          dark_sidebar_hover_color: string | null;
          dark_sidebar_muted_foreground_color: string | null;
          default_theme: string;
          destructive_color: string | null;
          favicon_url: string | null;
          foreground_color: string | null;
          id: string;
          logo_dark_square_url: string | null;
          logo_dark_url: string | null;
          logo_horizontal_url: string | null;
          logo_square_url: string | null;
          manifest_background_color: string | null;
          manifest_theme_color: string | null;
          muted_color: string | null;
          primary_color: string | null;
          secondary_color: string | null;
          sidebar_active_color: string | null;
          sidebar_color: string | null;
          sidebar_foreground_active_color: string | null;
          sidebar_foreground_color: string | null;
          sidebar_foreground_hover_color: string | null;
          sidebar_hover_color: string | null;
          sidebar_muted_foreground_color: string | null;
          updated_at: string;
        };
        Insert: {
          app_description?: string | null;
          app_name?: string;
          background_color?: string | null;
          border_color?: string | null;
          border_radius?: string | null;
          box_shadow?: string | null;
          box_shadow_color?: string | null;
          chart_1_color?: string | null;
          chart_2_color?: string | null;
          chart_3_color?: string | null;
          chart_4_color?: string | null;
          chart_5_color?: string | null;
          created_at?: string;
          custom_css?: string | null;
          dark_background_color?: string | null;
          dark_border_color?: string | null;
          dark_box_shadow_color?: string | null;
          dark_chart_1_color?: string | null;
          dark_chart_2_color?: string | null;
          dark_chart_3_color?: string | null;
          dark_chart_4_color?: string | null;
          dark_chart_5_color?: string | null;
          dark_destructive_color?: string | null;
          dark_foreground_color?: string | null;
          dark_muted_color?: string | null;
          dark_primary_color?: string | null;
          dark_secondary_color?: string | null;
          dark_sidebar_active_color?: string | null;
          dark_sidebar_color?: string | null;
          dark_sidebar_foreground_active_color?: string | null;
          dark_sidebar_foreground_color?: string | null;
          dark_sidebar_foreground_hover_color?: string | null;
          dark_sidebar_hover_color?: string | null;
          dark_sidebar_muted_foreground_color?: string | null;
          default_theme?: string;
          destructive_color?: string | null;
          favicon_url?: string | null;
          foreground_color?: string | null;
          id?: string;
          logo_dark_square_url?: string | null;
          logo_dark_url?: string | null;
          logo_horizontal_url?: string | null;
          logo_square_url?: string | null;
          manifest_background_color?: string | null;
          manifest_theme_color?: string | null;
          muted_color?: string | null;
          primary_color?: string | null;
          secondary_color?: string | null;
          sidebar_active_color?: string | null;
          sidebar_color?: string | null;
          sidebar_foreground_active_color?: string | null;
          sidebar_foreground_color?: string | null;
          sidebar_foreground_hover_color?: string | null;
          sidebar_hover_color?: string | null;
          sidebar_muted_foreground_color?: string | null;
          updated_at?: string;
        };
        Update: {
          app_description?: string | null;
          app_name?: string;
          background_color?: string | null;
          border_color?: string | null;
          border_radius?: string | null;
          box_shadow?: string | null;
          box_shadow_color?: string | null;
          chart_1_color?: string | null;
          chart_2_color?: string | null;
          chart_3_color?: string | null;
          chart_4_color?: string | null;
          chart_5_color?: string | null;
          created_at?: string;
          custom_css?: string | null;
          dark_background_color?: string | null;
          dark_border_color?: string | null;
          dark_box_shadow_color?: string | null;
          dark_chart_1_color?: string | null;
          dark_chart_2_color?: string | null;
          dark_chart_3_color?: string | null;
          dark_chart_4_color?: string | null;
          dark_chart_5_color?: string | null;
          dark_destructive_color?: string | null;
          dark_foreground_color?: string | null;
          dark_muted_color?: string | null;
          dark_primary_color?: string | null;
          dark_secondary_color?: string | null;
          dark_sidebar_active_color?: string | null;
          dark_sidebar_color?: string | null;
          dark_sidebar_foreground_active_color?: string | null;
          dark_sidebar_foreground_color?: string | null;
          dark_sidebar_foreground_hover_color?: string | null;
          dark_sidebar_hover_color?: string | null;
          dark_sidebar_muted_foreground_color?: string | null;
          default_theme?: string;
          destructive_color?: string | null;
          favicon_url?: string | null;
          foreground_color?: string | null;
          id?: string;
          logo_dark_square_url?: string | null;
          logo_dark_url?: string | null;
          logo_horizontal_url?: string | null;
          logo_square_url?: string | null;
          manifest_background_color?: string | null;
          manifest_theme_color?: string | null;
          muted_color?: string | null;
          primary_color?: string | null;
          secondary_color?: string | null;
          sidebar_active_color?: string | null;
          sidebar_color?: string | null;
          sidebar_foreground_active_color?: string | null;
          sidebar_foreground_color?: string | null;
          sidebar_foreground_hover_color?: string | null;
          sidebar_hover_color?: string | null;
          sidebar_muted_foreground_color?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      branding_themes: {
        Row: {
          border_radius: string | null;
          box_shadow: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          is_default: boolean;
          name: string;
          overrides_json: Json;
          source: string | null;
          source_meta: Json;
          spacing_json: Json;
          tokens_json: Json;
          typography_json: Json;
          updated_at: string;
        };
        Insert: {
          border_radius?: string | null;
          box_shadow?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_default?: boolean;
          name: string;
          overrides_json?: Json;
          source?: string | null;
          source_meta?: Json;
          spacing_json?: Json;
          tokens_json?: Json;
          typography_json?: Json;
          updated_at?: string;
        };
        Update: {
          border_radius?: string | null;
          box_shadow?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_default?: boolean;
          name?: string;
          overrides_json?: Json;
          source?: string | null;
          source_meta?: Json;
          spacing_json?: Json;
          tokens_json?: Json;
          typography_json?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      connection_profiles_meta: {
        Row: {
          created_at: string;
          db_host: string | null;
          db_name: string | null;
          id: string;
          is_active: boolean;
          is_system: boolean;
          kind: string;
          label: string;
          project_ref: string | null;
          supabase_url: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          db_host?: string | null;
          db_name?: string | null;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          kind: string;
          label: string;
          project_ref?: string | null;
          supabase_url?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          db_host?: string | null;
          db_name?: string | null;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          kind?: string;
          label?: string;
          project_ref?: string | null;
          supabase_url?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      consent_types: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_active: boolean;
          key: string;
          name: string;
          required: boolean;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          key: string;
          name: string;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          key?: string;
          name?: string;
          required?: boolean;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      contact_submissions: {
        Row: {
          auto_reply_sent: boolean;
          created_at: string;
          email: string;
          id: string;
          is_read: boolean;
          message: string;
          name: string;
          subject: string | null;
        };
        Insert: {
          auto_reply_sent?: boolean;
          created_at?: string;
          email: string;
          id?: string;
          is_read?: boolean;
          message: string;
          name: string;
          subject?: string | null;
        };
        Update: {
          auto_reply_sent?: boolean;
          created_at?: string;
          email?: string;
          id?: string;
          is_read?: boolean;
          message?: string;
          name?: string;
          subject?: string | null;
        };
        Relationships: [];
      };
      cookie_consent_settings: {
        Row: {
          created_at: string;
          description: string | null;
          enabled: boolean;
          id: boolean;
          policy_link: string | null;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          id?: boolean;
          policy_link?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          enabled?: boolean;
          id?: boolean;
          policy_link?: string | null;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      custom_form_submissions: {
        Row: {
          created_at: string;
          data: Json;
          form_id: string;
          id: string;
        };
        Insert: {
          created_at?: string;
          data?: Json;
          form_id: string;
          id?: string;
        };
        Update: {
          created_at?: string;
          data?: Json;
          form_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "custom_form_submissions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "custom_forms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "custom_form_submissions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "public_forms";
            referencedColumns: ["id"];
          },
        ];
      };
      custom_forms: {
        Row: {
          created_at: string;
          fields: Json;
          id: string;
          is_active: boolean;
          name: string;
          notification_email: string | null;
          slug: string;
          submit_button_text: string | null;
          success_message: string | null;
          updated_at: string;
          webhook_url: string | null;
        };
        Insert: {
          created_at?: string;
          fields?: Json;
          id?: string;
          is_active?: boolean;
          name: string;
          notification_email?: string | null;
          slug: string;
          submit_button_text?: string | null;
          success_message?: string | null;
          updated_at?: string;
          webhook_url?: string | null;
        };
        Update: {
          created_at?: string;
          fields?: Json;
          id?: string;
          is_active?: boolean;
          name?: string;
          notification_email?: string | null;
          slug?: string;
          submit_button_text?: string | null;
          success_message?: string | null;
          updated_at?: string;
          webhook_url?: string | null;
        };
        Relationships: [];
      };
      data_requests: {
        Row: {
          completed_at: string | null;
          created_at: string;
          handled_by: string | null;
          id: string;
          notes: string;
          requested_at: string;
          status: Database["public"]["Enums"]["data_request_status"];
          type: Database["public"]["Enums"]["data_request_type"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          handled_by?: string | null;
          id?: string;
          notes?: string;
          requested_at?: string;
          status?: Database["public"]["Enums"]["data_request_status"];
          type: Database["public"]["Enums"]["data_request_type"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          handled_by?: string | null;
          id?: string;
          notes?: string;
          requested_at?: string;
          status?: Database["public"]["Enums"]["data_request_status"];
          type?: Database["public"]["Enums"]["data_request_type"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      draw_ai_explanations: {
        Row: {
          consent_given: boolean;
          created_at: string;
          disclaimer_shown: boolean;
          draw_result_id: string | null;
          explanation: string | null;
          game_id: string;
          generated_set_id: string | null;
          id: string;
          model: string | null;
          prompt: string | null;
          provider: string | null;
          user_id: string;
        };
        Insert: {
          consent_given?: boolean;
          created_at?: string;
          disclaimer_shown?: boolean;
          draw_result_id?: string | null;
          explanation?: string | null;
          game_id: string;
          generated_set_id?: string | null;
          id?: string;
          model?: string | null;
          prompt?: string | null;
          provider?: string | null;
          user_id: string;
        };
        Update: {
          consent_given?: boolean;
          created_at?: string;
          disclaimer_shown?: boolean;
          draw_result_id?: string | null;
          explanation?: string | null;
          game_id?: string;
          generated_set_id?: string | null;
          id?: string;
          model?: string | null;
          prompt?: string | null;
          provider?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_ai_explanations_draw_result_id_fkey";
            columns: ["draw_result_id"];
            isOneToOne: false;
            referencedRelation: "draw_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_ai_explanations_draw_result_id_fkey";
            columns: ["draw_result_id"];
            isOneToOne: false;
            referencedRelation: "qualified_draw_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_ai_explanations_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_ai_explanations_generated_set_id_fkey";
            columns: ["generated_set_id"];
            isOneToOne: false;
            referencedRelation: "generated_sets";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_calendar_exceptions: {
        Row: {
          day: string;
          expected: boolean;
          game_key: string;
          slot: string;
        };
        Insert: {
          day: string;
          expected: boolean;
          game_key: string;
          slot: string;
        };
        Update: {
          day?: string;
          expected?: boolean;
          game_key?: string;
          slot?: string;
        };
        Relationships: [];
      };
      draw_catalog_items: {
        Row: {
          catalog_type: string;
          created_at: string;
          date_release: string | null;
          date_sales_end: string | null;
          description: string | null;
          external_id: number | null;
          highest_win: number | null;
          id: string;
          image_url: string | null;
          name: string;
          price: number | null;
          raw_payload: Json;
          source_ref: string | null;
          status: string | null;
          updated_at: string;
        };
        Insert: {
          catalog_type: string;
          created_at?: string;
          date_release?: string | null;
          date_sales_end?: string | null;
          description?: string | null;
          external_id?: number | null;
          highest_win?: number | null;
          id?: string;
          image_url?: string | null;
          name: string;
          price?: number | null;
          raw_payload?: Json;
          source_ref?: string | null;
          status?: string | null;
          updated_at?: string;
        };
        Update: {
          catalog_type?: string;
          created_at?: string;
          date_release?: string | null;
          date_sales_end?: string | null;
          description?: string | null;
          external_id?: number | null;
          highest_win?: number | null;
          id?: string;
          image_url?: string | null;
          name?: string;
          price?: number | null;
          raw_payload?: Json;
          source_ref?: string | null;
          status?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      draw_frequency_state: {
        Row: {
          counts: Json;
          game_id: string;
          total_draws: number | null;
        };
        Insert: {
          counts?: Json;
          game_id: string;
          total_draws?: number | null;
        };
        Update: {
          counts?: Json;
          game_id?: string;
          total_draws?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "draw_frequency_state_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: true;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_game_infos: {
        Row: {
          closest_prize_pool_type: string | null;
          closest_prize_value: number | null;
          coupon_price_text: string | null;
          created_at: string;
          draws_label: string | null;
          external_game_type: string;
          game_id: string;
          next_draw_at: string | null;
          play_site_path: string | null;
          raw_payload: Json;
          synced_at: string | null;
          updated_at: string;
        };
        Insert: {
          closest_prize_pool_type?: string | null;
          closest_prize_value?: number | null;
          coupon_price_text?: string | null;
          created_at?: string;
          draws_label?: string | null;
          external_game_type: string;
          game_id: string;
          next_draw_at?: string | null;
          play_site_path?: string | null;
          raw_payload?: Json;
          synced_at?: string | null;
          updated_at?: string;
        };
        Update: {
          closest_prize_pool_type?: string | null;
          closest_prize_value?: number | null;
          coupon_price_text?: string | null;
          created_at?: string;
          draws_label?: string | null;
          external_game_type?: string;
          game_id?: string;
          next_draw_at?: string | null;
          play_site_path?: string | null;
          raw_payload?: Json;
          synced_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_game_infos_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: true;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_game_schedules: {
        Row: {
          created_at: string;
          day_of_week: number;
          draw_time: string;
          end_time: string | null;
          game_id: string;
          id: string;
          interval_minutes: number | null;
          is_active: boolean;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          day_of_week: number;
          draw_time: string;
          end_time?: string | null;
          game_id: string;
          id?: string;
          interval_minutes?: number | null;
          is_active?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          day_of_week?: number;
          draw_time?: string;
          end_time?: string | null;
          game_id?: string;
          id?: string;
          interval_minutes?: number | null;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_game_schedules_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_games: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          key: string;
          main_numbers_count: number;
          main_numbers_count_min: number | null;
          main_numbers_max: number;
          main_numbers_min: number;
          name: string;
          rules_summary: string | null;
          special_numbers_count: number;
          special_numbers_max: number | null;
          special_numbers_min: number | null;
          timezone: string;
          ui_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          key: string;
          main_numbers_count: number;
          main_numbers_count_min?: number | null;
          main_numbers_max: number;
          main_numbers_min?: number;
          name: string;
          rules_summary?: string | null;
          special_numbers_count?: number;
          special_numbers_max?: number | null;
          special_numbers_min?: number | null;
          timezone?: string;
          ui_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          key?: string;
          main_numbers_count?: number;
          main_numbers_count_min?: number | null;
          main_numbers_max?: number;
          main_numbers_min?: number;
          name?: string;
          rules_summary?: string | null;
          special_numbers_count?: number;
          special_numbers_max?: number | null;
          special_numbers_min?: number | null;
          timezone?: string;
          ui_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      draw_highest_wins: {
        Row: {
          address: string | null;
          amount_fixed: number | null;
          bonus: number | null;
          created_at: string;
          external_game_type: string;
          game_id: string | null;
          id: string;
          place: string | null;
          rank: string | null;
          raw_payload: Json;
          source_ref: string;
          win_date_utc: string | null;
        };
        Insert: {
          address?: string | null;
          amount_fixed?: number | null;
          bonus?: number | null;
          created_at?: string;
          external_game_type: string;
          game_id?: string | null;
          id?: string;
          place?: string | null;
          rank?: string | null;
          raw_payload?: Json;
          source_ref: string;
          win_date_utc?: string | null;
        };
        Update: {
          address?: string | null;
          amount_fixed?: number | null;
          bonus?: number | null;
          created_at?: string;
          external_game_type?: string;
          game_id?: string | null;
          id?: string;
          place?: string | null;
          rank?: string | null;
          raw_payload?: Json;
          source_ref?: string;
          win_date_utc?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "draw_highest_wins_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_imports: {
        Row: {
          created_at: string;
          error_count: number;
          file_name: string;
          finished_at: string | null;
          game_id: string | null;
          id: string;
          import_type: string;
          mapping_json: Json;
          processed_count: number;
          started_at: string | null;
          status: string;
          storage_path: string | null;
          summary_json: Json;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          error_count?: number;
          file_name: string;
          finished_at?: string | null;
          game_id?: string | null;
          id?: string;
          import_type: string;
          mapping_json?: Json;
          processed_count?: number;
          started_at?: string | null;
          status?: string;
          storage_path?: string | null;
          summary_json?: Json;
          user_id: string;
        };
        Update: {
          created_at?: string;
          error_count?: number;
          file_name?: string;
          finished_at?: string | null;
          game_id?: string | null;
          id?: string;
          import_type?: string;
          mapping_json?: Json;
          processed_count?: number;
          started_at?: string | null;
          status?: string;
          storage_path?: string | null;
          summary_json?: Json;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_imports_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_jackpot_snapshots: {
        Row: {
          created_at: string;
          game_id: string;
          id: string;
          jackpot_plus_value: number | null;
          jackpot_value: number | null;
          next_draw_at: string | null;
          raw_payload: Json;
          snapshot_at: string;
          source_ref: string | null;
        };
        Insert: {
          created_at?: string;
          game_id: string;
          id?: string;
          jackpot_plus_value?: number | null;
          jackpot_value?: number | null;
          next_draw_at?: string | null;
          raw_payload?: Json;
          snapshot_at: string;
          source_ref?: string | null;
        };
        Update: {
          created_at?: string;
          game_id?: string;
          id?: string;
          jackpot_plus_value?: number | null;
          jackpot_value?: number | null;
          next_draw_at?: string | null;
          raw_payload?: Json;
          snapshot_at?: string;
          source_ref?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "draw_jackpot_snapshots_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_lab_analysis: {
        Row: {
          commentary: string | null;
          model: string | null;
          report_day: string;
          started_at: string;
          status: string;
        };
        Insert: {
          commentary?: string | null;
          model?: string | null;
          report_day: string;
          started_at?: string;
          status?: string;
        };
        Update: {
          commentary?: string | null;
          model?: string | null;
          report_day?: string;
          started_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      draw_lab_reports: {
        Row: {
          ends: string;
          games: Json;
          generated_at: string;
          period: string;
          starts: string;
        };
        Insert: {
          ends: string;
          games: Json;
          generated_at?: string;
          period: string;
          starts: string;
        };
        Update: {
          ends?: string;
          games?: Json;
          generated_at?: string;
          period?: string;
          starts?: string;
        };
        Relationships: [];
      };
      draw_lab_rounds: {
        Row: {
          game_id: string;
          id: string;
          picks: Json;
          result_id: string | null;
          saved_at: string;
          trained_until: string;
        };
        Insert: {
          game_id: string;
          id?: string;
          picks: Json;
          result_id?: string | null;
          saved_at?: string;
          trained_until: string;
        };
        Update: {
          game_id?: string;
          id?: string;
          picks?: Json;
          result_id?: string | null;
          saved_at?: string;
          trained_until?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_lab_rounds_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_lab_rounds_result_id_fkey";
            columns: ["result_id"];
            isOneToOne: false;
            referencedRelation: "draw_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_lab_rounds_result_id_fkey";
            columns: ["result_id"];
            isOneToOne: false;
            referencedRelation: "qualified_draw_results";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_locations: {
        Row: {
          address: string | null;
          city: string | null;
          created_at: string;
          email: string | null;
          gps_lat: number | null;
          gps_lng: number | null;
          id: string;
          location_type: string;
          name: string;
          opening_hours: Json | null;
          phone: string | null;
          raw_payload: Json;
          source_ref: string | null;
          updated_at: string;
          zip_code: string | null;
        };
        Insert: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          gps_lat?: number | null;
          gps_lng?: number | null;
          id?: string;
          location_type: string;
          name: string;
          opening_hours?: Json | null;
          phone?: string | null;
          raw_payload?: Json;
          source_ref?: string | null;
          updated_at?: string;
          zip_code?: string | null;
        };
        Update: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          email?: string | null;
          gps_lat?: number | null;
          gps_lng?: number | null;
          id?: string;
          location_type?: string;
          name?: string;
          opening_hours?: Json | null;
          phone?: string | null;
          raw_payload?: Json;
          source_ref?: string | null;
          updated_at?: string;
          zip_code?: string | null;
        };
        Relationships: [];
      };
      draw_result_calendar: {
        Row: {
          game_key: string;
          slot: string;
          valid_from: string;
          valid_until: string | null;
          weekday: number;
        };
        Insert: {
          game_key: string;
          slot: string;
          valid_from: string;
          valid_until?: string | null;
          weekday: number;
        };
        Update: {
          game_key?: string;
          slot?: string;
          valid_from?: string;
          valid_until?: string | null;
          weekday?: number;
        };
        Relationships: [];
      };
      draw_result_reviews: {
        Row: {
          reason: string;
          result_id: string;
        };
        Insert: {
          reason: string;
          result_id: string;
        };
        Update: {
          reason?: string;
          result_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_result_reviews_result_id_fkey";
            columns: ["result_id"];
            isOneToOne: true;
            referencedRelation: "draw_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_result_reviews_result_id_fkey";
            columns: ["result_id"];
            isOneToOne: true;
            referencedRelation: "qualified_draw_results";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_result_tiers: {
        Row: {
          created_at: string;
          currency: string;
          draw_result_id: string;
          id: string;
          prize_amount: number | null;
          tier_code: string;
          tier_label: string;
          updated_at: string;
          winners_count: number | null;
        };
        Insert: {
          created_at?: string;
          currency?: string;
          draw_result_id: string;
          id?: string;
          prize_amount?: number | null;
          tier_code: string;
          tier_label: string;
          updated_at?: string;
          winners_count?: number | null;
        };
        Update: {
          created_at?: string;
          currency?: string;
          draw_result_id?: string;
          id?: string;
          prize_amount?: number | null;
          tier_code?: string;
          tier_label?: string;
          updated_at?: string;
          winners_count?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "draw_result_tiers_draw_result_id_fkey";
            columns: ["draw_result_id"];
            isOneToOne: false;
            referencedRelation: "draw_results";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "draw_result_tiers_draw_result_id_fkey";
            columns: ["draw_result_id"];
            isOneToOne: false;
            referencedRelation: "qualified_draw_results";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_results: {
        Row: {
          created_at: string;
          dedupe_key: string;
          draw_date: string;
          draw_system_id: number;
          game_id: string;
          id: string;
          main_numbers: number[];
          raw_payload: Json;
          source_ref: string | null;
          source_type: string;
          special_numbers: number[];
          synced_at: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          dedupe_key: string;
          draw_date: string;
          draw_system_id: number;
          game_id: string;
          id?: string;
          main_numbers: number[];
          raw_payload?: Json;
          source_ref?: string | null;
          source_type?: string;
          special_numbers?: number[];
          synced_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          dedupe_key?: string;
          draw_date?: string;
          draw_system_id?: number;
          game_id?: string;
          id?: string;
          main_numbers?: number[];
          raw_payload?: Json;
          source_ref?: string | null;
          source_type?: string;
          special_numbers?: number[];
          synced_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_results_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_stats_snapshots: {
        Row: {
          cold_numbers: Json;
          computed_at: string;
          created_at: string;
          date_from: string | null;
          date_to: string | null;
          frequency_main: Json;
          frequency_special: Json;
          game_id: string;
          hot_numbers: Json;
          id: string;
          snapshot_type: string;
          summary_json: Json;
          total_draws: number;
        };
        Insert: {
          cold_numbers?: Json;
          computed_at?: string;
          created_at?: string;
          date_from?: string | null;
          date_to?: string | null;
          frequency_main?: Json;
          frequency_special?: Json;
          game_id: string;
          hot_numbers?: Json;
          id?: string;
          snapshot_type: string;
          summary_json?: Json;
          total_draws?: number;
        };
        Update: {
          cold_numbers?: Json;
          computed_at?: string;
          created_at?: string;
          date_from?: string | null;
          date_to?: string | null;
          frequency_main?: Json;
          frequency_special?: Json;
          game_id?: string;
          hot_numbers?: Json;
          id?: string;
          snapshot_type?: string;
          summary_json?: Json;
          total_draws?: number;
        };
        Relationships: [
          {
            foreignKeyName: "draw_stats_snapshots_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_sync_jobs: {
        Row: {
          attempts_count: number;
          created_at: string;
          date_from: string | null;
          date_to: string | null;
          error_message: string | null;
          finished_at: string | null;
          game_id: string | null;
          heartbeat_at: string | null;
          id: string;
          job_type: string;
          logs_json: Json;
          records_created: number;
          records_skipped: number;
          records_updated: number;
          started_at: string | null;
          status: string;
          trigger_type: string;
        };
        Insert: {
          attempts_count?: number;
          created_at?: string;
          date_from?: string | null;
          date_to?: string | null;
          error_message?: string | null;
          finished_at?: string | null;
          game_id?: string | null;
          heartbeat_at?: string | null;
          id?: string;
          job_type: string;
          logs_json?: Json;
          records_created?: number;
          records_skipped?: number;
          records_updated?: number;
          started_at?: string | null;
          status?: string;
          trigger_type?: string;
        };
        Update: {
          attempts_count?: number;
          created_at?: string;
          date_from?: string | null;
          date_to?: string | null;
          error_message?: string | null;
          finished_at?: string | null;
          game_id?: string | null;
          heartbeat_at?: string | null;
          id?: string;
          job_type?: string;
          logs_json?: Json;
          records_created?: number;
          records_skipped?: number;
          records_updated?: number;
          started_at?: string | null;
          status?: string;
          trigger_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_sync_jobs_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      draw_user_subscriptions: {
        Row: {
          created_at: string;
          game_id: string;
          id: string;
          notify_jackpots: boolean;
          notify_new_results: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          game_id: string;
          id?: string;
          notify_jackpots?: boolean;
          notify_new_results?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          game_id?: string;
          id?: string;
          notify_jackpots?: boolean;
          notify_new_results?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "draw_user_subscriptions_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      email_outbox: {
        Row: {
          attempts: number;
          body_html: string | null;
          body_text: string;
          context: string;
          created_at: string;
          id: string;
          last_error: string | null;
          max_attempts: number;
          sent_at: string | null;
          status: string;
          subject: string;
          to_email: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          body_html?: string | null;
          body_text: string;
          context?: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          max_attempts?: number;
          sent_at?: string | null;
          status?: string;
          subject: string;
          to_email: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          body_html?: string | null;
          body_text?: string;
          context?: string;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          max_attempts?: number;
          sent_at?: string | null;
          status?: string;
          subject?: string;
          to_email?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_templates: {
        Row: {
          code: string;
          created_at: string;
          html_body: string;
          id: string;
          is_active: boolean;
          name: string;
          plain_text_body: string;
          slug: string;
          subject: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          html_body?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          plain_text_body?: string;
          slug: string;
          subject?: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          html_body?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          plain_text_body?: string;
          slug?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      error_pages: {
        Row: {
          background_color: string | null;
          button_link: string | null;
          button_text: string | null;
          created_at: string;
          description: string | null;
          error_code: string;
          headline: string | null;
          id: string;
          updated_at: string;
        };
        Insert: {
          background_color?: string | null;
          button_link?: string | null;
          button_text?: string | null;
          created_at?: string;
          description?: string | null;
          error_code: string;
          headline?: string | null;
          id?: string;
          updated_at?: string;
        };
        Update: {
          background_color?: string | null;
          button_link?: string | null;
          button_text?: string | null;
          created_at?: string;
          description?: string | null;
          error_code?: string;
          headline?: string | null;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      feature_flags: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_enabled: boolean;
          key: string;
          name: string;
          rollout_percentage: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_enabled?: boolean;
          key: string;
          name: string;
          rollout_percentage?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_enabled?: boolean;
          key?: string;
          name?: string;
          rollout_percentage?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      fx_rates: {
        Row: {
          base_currency: string;
          created_at: string;
          id: string;
          quote_currency: string;
          rate: number;
          rate_date: string;
          raw_payload: Json;
          source: string;
        };
        Insert: {
          base_currency: string;
          created_at?: string;
          id?: string;
          quote_currency?: string;
          rate: number;
          rate_date: string;
          raw_payload?: Json;
          source?: string;
        };
        Update: {
          base_currency?: string;
          created_at?: string;
          id?: string;
          quote_currency?: string;
          rate?: number;
          rate_date?: string;
          raw_payload?: Json;
          source?: string;
        };
        Relationships: [];
      };
      generated_sets: {
        Row: {
          ai_used: boolean;
          comparison_group_id: string | null;
          created_at: string;
          disclaimer_shown: boolean;
          filters_json: Json;
          game_id: string;
          generation_mode: string;
          id: string;
          main_numbers: number[];
          notify_from: string | null;
          notify_min_hits: number | null;
          special_numbers: number[];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          ai_used?: boolean;
          comparison_group_id?: string | null;
          created_at?: string;
          disclaimer_shown?: boolean;
          filters_json?: Json;
          game_id: string;
          generation_mode: string;
          id?: string;
          main_numbers: number[];
          notify_from?: string | null;
          notify_min_hits?: number | null;
          special_numbers?: number[];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          ai_used?: boolean;
          comparison_group_id?: string | null;
          created_at?: string;
          disclaimer_shown?: boolean;
          filters_json?: Json;
          game_id?: string;
          generation_mode?: string;
          id?: string;
          main_numbers?: number[];
          notify_from?: string | null;
          notify_min_hits?: number | null;
          special_numbers?: number[];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generated_sets_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      groups: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      landing_ab_tests: {
        Row: {
          clicks: number;
          created_at: string;
          id: string;
          impressions: number;
          is_active: boolean;
          name: string;
          section_id: string;
          variants: Json;
          weights: Json;
        };
        Insert: {
          clicks?: number;
          created_at?: string;
          id?: string;
          impressions?: number;
          is_active?: boolean;
          name: string;
          section_id: string;
          variants?: Json;
          weights?: Json;
        };
        Update: {
          clicks?: number;
          created_at?: string;
          id?: string;
          impressions?: number;
          is_active?: boolean;
          name?: string;
          section_id?: string;
          variants?: Json;
          weights?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "landing_ab_tests_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "landing_sections";
            referencedColumns: ["id"];
          },
        ];
      };
      landing_menu: {
        Row: {
          created_at: string;
          href: string;
          id: string;
          is_external: boolean;
          label: string;
          location: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          href: string;
          id?: string;
          is_external?: boolean;
          label: string;
          location: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          href?: string;
          id?: string;
          is_external?: boolean;
          label?: string;
          location?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      landing_page_templates: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          metadata: Json;
          name: string;
          sections: Json;
          slug: string;
          source_widgetlab_asset_id: string | null;
          source_widgetlab_slug: string | null;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          metadata?: Json;
          name: string;
          sections?: Json;
          slug: string;
          source_widgetlab_asset_id?: string | null;
          source_widgetlab_slug?: string | null;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          metadata?: Json;
          name?: string;
          sections?: Json;
          slug?: string;
          source_widgetlab_asset_id?: string | null;
          source_widgetlab_slug?: string | null;
        };
        Relationships: [];
      };
      landing_section_templates: {
        Row: {
          content: Json;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          section_type: string;
          source_widgetlab_asset_id: string | null;
          source_widgetlab_slug: string | null;
        };
        Insert: {
          content?: Json;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          section_type: string;
          source_widgetlab_asset_id?: string | null;
          source_widgetlab_slug?: string | null;
        };
        Update: {
          content?: Json;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          section_type?: string;
          source_widgetlab_asset_id?: string | null;
          source_widgetlab_slug?: string | null;
        };
        Relationships: [];
      };
      landing_section_types: {
        Row: {
          component_code: string;
          component_fields: Json;
          created_at: string;
          id: string;
          label: string;
          type_key: string;
        };
        Insert: {
          component_code: string;
          component_fields?: Json;
          created_at?: string;
          id?: string;
          label: string;
          type_key: string;
        };
        Update: {
          component_code?: string;
          component_fields?: Json;
          created_at?: string;
          id?: string;
          label?: string;
          type_key?: string;
        };
        Relationships: [];
      };
      landing_sections: {
        Row: {
          animation: string | null;
          animation_delay: number | null;
          auth_visibility: string | null;
          component_code: string | null;
          component_fields: Json | null;
          content: Json;
          created_at: string;
          custom_css: string | null;
          id: string;
          is_published: boolean;
          page: string;
          password_hash: string | null;
          publish_at: string | null;
          section_type: string;
          sort_order: number;
          translations: Json | null;
          updated_at: string;
        };
        Insert: {
          animation?: string | null;
          animation_delay?: number | null;
          auth_visibility?: string | null;
          component_code?: string | null;
          component_fields?: Json | null;
          content?: Json;
          created_at?: string;
          custom_css?: string | null;
          id?: string;
          is_published?: boolean;
          page?: string;
          password_hash?: string | null;
          publish_at?: string | null;
          section_type: string;
          sort_order?: number;
          translations?: Json | null;
          updated_at?: string;
        };
        Update: {
          animation?: string | null;
          animation_delay?: number | null;
          auth_visibility?: string | null;
          component_code?: string | null;
          component_fields?: Json | null;
          content?: Json;
          created_at?: string;
          custom_css?: string | null;
          id?: string;
          is_published?: boolean;
          page?: string;
          password_hash?: string | null;
          publish_at?: string | null;
          section_type?: string;
          sort_order?: number;
          translations?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      legal_document_acceptances: {
        Row: {
          accepted_at: string;
          accepted_ip: unknown;
          document_id: string;
          document_key: string;
          id: string;
          user_agent: string | null;
          user_id: string;
          version: string;
        };
        Insert: {
          accepted_at?: string;
          accepted_ip?: unknown;
          document_id: string;
          document_key: string;
          id?: string;
          user_agent?: string | null;
          user_id: string;
          version: string;
        };
        Update: {
          accepted_at?: string;
          accepted_ip?: unknown;
          document_id?: string;
          document_key?: string;
          id?: string;
          user_agent?: string | null;
          user_id?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "legal_document_acceptances_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "legal_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      legal_documents: {
        Row: {
          content_markdown: string;
          created_at: string;
          created_by: string | null;
          document_key: string;
          id: string;
          is_required: boolean;
          published_at: string | null;
          show_on_auth: boolean;
          show_on_frontpage: boolean;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
          version: string;
        };
        Insert: {
          content_markdown?: string;
          created_at?: string;
          created_by?: string | null;
          document_key: string;
          id?: string;
          is_required?: boolean;
          published_at?: string | null;
          show_on_auth?: boolean;
          show_on_frontpage?: boolean;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          version: string;
        };
        Update: {
          content_markdown?: string;
          created_at?: string;
          created_by?: string | null;
          document_key?: string;
          id?: string;
          is_required?: boolean;
          published_at?: string | null;
          show_on_auth?: boolean;
          show_on_frontpage?: boolean;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: string;
        };
        Relationships: [];
      };
      live_chat_settings: {
        Row: {
          button_color: string | null;
          button_label: string | null;
          created_at: string;
          enabled: boolean;
          form_placeholder: string | null;
          form_title: string | null;
          id: boolean;
          link_url: string | null;
          mode: string | null;
          position: string | null;
          updated_at: string;
          whatsapp_number: string | null;
        };
        Insert: {
          button_color?: string | null;
          button_label?: string | null;
          created_at?: string;
          enabled?: boolean;
          form_placeholder?: string | null;
          form_title?: string | null;
          id?: boolean;
          link_url?: string | null;
          mode?: string | null;
          position?: string | null;
          updated_at?: string;
          whatsapp_number?: string | null;
        };
        Update: {
          button_color?: string | null;
          button_label?: string | null;
          created_at?: string;
          enabled?: boolean;
          form_placeholder?: string | null;
          form_title?: string | null;
          id?: boolean;
          link_url?: string | null;
          mode?: string | null;
          position?: string | null;
          updated_at?: string;
          whatsapp_number?: string | null;
        };
        Relationships: [];
      };
      migration_jobs: {
        Row: {
          cutover_result_json: Json | null;
          finished_at: string | null;
          freeze_writes: boolean;
          id: string;
          includes_storage: boolean;
          preflight_result_json: Json | null;
          requested_at: string;
          requested_by: string | null;
          source_kind: string | null;
          source_profile_ref: string | null;
          started_at: string | null;
          status: string;
          target_kind: string | null;
          target_profile_ref: string | null;
        };
        Insert: {
          cutover_result_json?: Json | null;
          finished_at?: string | null;
          freeze_writes?: boolean;
          id?: string;
          includes_storage?: boolean;
          preflight_result_json?: Json | null;
          requested_at?: string;
          requested_by?: string | null;
          source_kind?: string | null;
          source_profile_ref?: string | null;
          started_at?: string | null;
          status?: string;
          target_kind?: string | null;
          target_profile_ref?: string | null;
        };
        Update: {
          cutover_result_json?: Json | null;
          finished_at?: string | null;
          freeze_writes?: boolean;
          id?: string;
          includes_storage?: boolean;
          preflight_result_json?: Json | null;
          requested_at?: string;
          requested_by?: string | null;
          source_kind?: string | null;
          source_profile_ref?: string | null;
          started_at?: string | null;
          status?: string;
          target_kind?: string | null;
          target_profile_ref?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "migration_jobs_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      newsletter_subscribers: {
        Row: {
          confirmation_expires_at: string | null;
          confirmation_token: string | null;
          created_at: string;
          email: string;
          id: string;
          is_active: boolean;
          is_confirmed: boolean;
        };
        Insert: {
          confirmation_expires_at?: string | null;
          confirmation_token?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          is_active?: boolean;
          is_confirmed?: boolean;
        };
        Update: {
          confirmation_expires_at?: string | null;
          confirmation_token?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          is_confirmed?: boolean;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          is_read: boolean;
          link: string | null;
          message: string;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          link?: string | null;
          message?: string;
          read_at?: string | null;
          title: string;
          type?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          link?: string | null;
          message?: string;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      page_analytics: {
        Row: {
          created_at: string;
          event_type: string;
          id: string;
          metadata: Json | null;
          page: string;
          session_id: string | null;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          id?: string;
          metadata?: Json | null;
          page: string;
          session_id?: string | null;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          id?: string;
          metadata?: Json | null;
          page?: string;
          session_id?: string | null;
        };
        Relationships: [];
      };
      payment_checkout_sessions: {
        Row: {
          amount: number | null;
          created_at: string;
          currency: string | null;
          external_session_id: string | null;
          external_url: string | null;
          id: string;
          mapping_id: string | null;
          metadata: Json;
          provider_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          amount?: number | null;
          created_at?: string;
          currency?: string | null;
          external_session_id?: string | null;
          external_url?: string | null;
          id?: string;
          mapping_id?: string | null;
          metadata?: Json;
          provider_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          currency?: string | null;
          external_session_id?: string | null;
          external_url?: string | null;
          id?: string;
          mapping_id?: string | null;
          metadata?: Json;
          provider_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_checkout_sessions_mapping_id_fkey";
            columns: ["mapping_id"];
            isOneToOne: false;
            referencedRelation: "payment_provider_plan_mappings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_checkout_sessions_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "payment_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_events: {
        Row: {
          created_at: string;
          error_message: string | null;
          event_type: string;
          external_event_id: string;
          id: string;
          payload: Json;
          processed_at: string | null;
          provider_key: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          error_message?: string | null;
          event_type: string;
          external_event_id: string;
          id?: string;
          payload?: Json;
          processed_at?: string | null;
          provider_key: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          error_message?: string | null;
          event_type?: string;
          external_event_id?: string;
          id?: string;
          payload?: Json;
          processed_at?: string | null;
          provider_key?: string;
          status?: string;
        };
        Relationships: [];
      };
      payment_plans: {
        Row: {
          created_at: string;
          description: string;
          duration_days: number | null;
          entitlement_keys: string[];
          id: string;
          is_active: boolean;
          key: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          duration_days?: number | null;
          entitlement_keys?: string[];
          id?: string;
          is_active?: boolean;
          key: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          duration_days?: number | null;
          entitlement_keys?: string[];
          id?: string;
          is_active?: boolean;
          key?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_provider_plan_mappings: {
        Row: {
          checkout_enabled: boolean;
          created_at: string;
          currency: string;
          external_level_id: string | null;
          external_price_id: string | null;
          id: string;
          min_amount: number | null;
          mode: string;
          plan_id: string;
          provider_id: string;
          public_label: string;
          updated_at: string;
        };
        Insert: {
          checkout_enabled?: boolean;
          created_at?: string;
          currency?: string;
          external_level_id?: string | null;
          external_price_id?: string | null;
          id?: string;
          min_amount?: number | null;
          mode?: string;
          plan_id: string;
          provider_id: string;
          public_label?: string;
          updated_at?: string;
        };
        Update: {
          checkout_enabled?: boolean;
          created_at?: string;
          currency?: string;
          external_level_id?: string | null;
          external_price_id?: string | null;
          id?: string;
          min_amount?: number | null;
          mode?: string;
          plan_id?: string;
          provider_id?: string;
          public_label?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_provider_plan_mappings_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "payment_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_provider_plan_mappings_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "payment_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_providers: {
        Row: {
          created_at: string;
          id: string;
          is_enabled: boolean;
          key: string;
          name: string;
          provider_type: string;
          public_config: Json;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          key: string;
          name: string;
          provider_type: string;
          public_config?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          key?: string;
          name?: string;
          provider_type?: string;
          public_config?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_subscriptions: {
        Row: {
          created_at: string;
          current_period_end: string | null;
          external_subscription_id: string;
          id: string;
          mapping_id: string | null;
          provider_id: string;
          raw_payload: Json;
          status: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          current_period_end?: string | null;
          external_subscription_id: string;
          id?: string;
          mapping_id?: string | null;
          provider_id: string;
          raw_payload?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          current_period_end?: string | null;
          external_subscription_id?: string;
          id?: string;
          mapping_id?: string | null;
          provider_id?: string;
          raw_payload?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_subscriptions_mapping_id_fkey";
            columns: ["mapping_id"];
            isOneToOne: false;
            referencedRelation: "payment_provider_plan_mappings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_subscriptions_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "payment_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_transactions: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          external_transaction_id: string | null;
          id: string;
          mapping_id: string | null;
          occurred_at: string;
          payer_email: string | null;
          provider_id: string;
          raw_payload: Json;
          status: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          amount?: number;
          created_at?: string;
          currency?: string;
          external_transaction_id?: string | null;
          id?: string;
          mapping_id?: string | null;
          occurred_at?: string;
          payer_email?: string | null;
          provider_id: string;
          raw_payload?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          external_transaction_id?: string | null;
          id?: string;
          mapping_id?: string | null;
          occurred_at?: string;
          payer_email?: string | null;
          provider_id?: string;
          raw_payload?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_transactions_mapping_id_fkey";
            columns: ["mapping_id"];
            isOneToOne: false;
            referencedRelation: "payment_provider_plan_mappings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_transactions_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "payment_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      permissions: {
        Row: {
          category: string;
          code: string;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
        };
        Insert: {
          category?: string;
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          category?: string;
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["profile_account_status"] | null;
          address: string | null;
          address_line_1: string | null;
          address_line_2: string | null;
          avatar_url: string | null;
          billing_address: string | null;
          billing_city: string | null;
          billing_country: string | null;
          billing_postal_code: string | null;
          city: string | null;
          company_name: string | null;
          country: string | null;
          created_at: string;
          deleted_at: string | null;
          first_name: string | null;
          id: string;
          last_login_at: string | null;
          last_name: string | null;
          locale: string;
          onboarding_completed: boolean;
          phone: string | null;
          postal_code: string | null;
          tax_id: string | null;
          theme_preference: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          account_status?: Database["public"]["Enums"]["profile_account_status"] | null;
          address?: string | null;
          address_line_1?: string | null;
          address_line_2?: string | null;
          avatar_url?: string | null;
          billing_address?: string | null;
          billing_city?: string | null;
          billing_country?: string | null;
          billing_postal_code?: string | null;
          city?: string | null;
          company_name?: string | null;
          country?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          first_name?: string | null;
          id?: string;
          last_login_at?: string | null;
          last_name?: string | null;
          locale?: string;
          onboarding_completed?: boolean;
          phone?: string | null;
          postal_code?: string | null;
          tax_id?: string | null;
          theme_preference?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          account_status?: Database["public"]["Enums"]["profile_account_status"] | null;
          address?: string | null;
          address_line_1?: string | null;
          address_line_2?: string | null;
          avatar_url?: string | null;
          billing_address?: string | null;
          billing_city?: string | null;
          billing_country?: string | null;
          billing_postal_code?: string | null;
          city?: string | null;
          company_name?: string | null;
          country?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          first_name?: string | null;
          id?: string;
          last_login_at?: string | null;
          last_name?: string | null;
          locale?: string;
          onboarding_completed?: boolean;
          phone?: string | null;
          postal_code?: string | null;
          tax_id?: string | null;
          theme_preference?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          bucket: string;
          count: number;
          created_at: string;
          id: string;
          key: string;
          updated_at: string;
          window_start: string;
        };
        Insert: {
          bucket: string;
          count?: number;
          created_at?: string;
          id?: string;
          key: string;
          updated_at?: string;
          window_start: string;
        };
        Update: {
          bucket?: string;
          count?: number;
          created_at?: string;
          id?: string;
          key?: string;
          updated_at?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      realtime_refresh: {
        Row: {
          id: string;
          revision: string;
          topic: string;
          user_id: string | null;
        };
        Insert: {
          id?: string;
          revision?: string;
          topic: string;
          user_id?: string | null;
        };
        Update: {
          id?: string;
          revision?: string;
          topic?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      redirect_rules: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          source_path: string;
          status_code: number;
          target_url: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          source_path: string;
          status_code?: number;
          target_url: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          source_path?: string;
          status_code?: number;
          target_url?: string;
        };
        Relationships: [];
      };
      registration_age_attestations: {
        Row: {
          attested_at: string;
          attested_ip: unknown;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          attested_at?: string;
          attested_ip?: unknown;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          attested_at?: string;
          attested_ip?: unknown;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      registration_settings: {
        Row: {
          allow_admin_creation: boolean;
          allow_email_invitation: boolean;
          allow_self_signup: boolean;
          created_at: string;
          default_role: Database["public"]["Enums"]["app_role"];
          id: string;
          require_email_verification: boolean;
          updated_at: string;
        };
        Insert: {
          allow_admin_creation?: boolean;
          allow_email_invitation?: boolean;
          allow_self_signup?: boolean;
          created_at?: string;
          default_role?: Database["public"]["Enums"]["app_role"];
          id?: string;
          require_email_verification?: boolean;
          updated_at?: string;
        };
        Update: {
          allow_admin_creation?: boolean;
          allow_email_invitation?: boolean;
          allow_self_signup?: boolean;
          created_at?: string;
          default_role?: Database["public"]["Enums"]["app_role"];
          id?: string;
          require_email_verification?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      restore_jobs: {
        Row: {
          backup_id: string;
          finished_at: string | null;
          id: string;
          mode: string;
          preflight_result_json: Json | null;
          requested_at: string;
          requested_by: string;
          result_json: Json | null;
          started_at: string | null;
          status: string;
          target_profile_id: string | null;
        };
        Insert: {
          backup_id: string;
          finished_at?: string | null;
          id?: string;
          mode?: string;
          preflight_result_json?: Json | null;
          requested_at?: string;
          requested_by: string;
          result_json?: Json | null;
          started_at?: string | null;
          status: string;
          target_profile_id?: string | null;
        };
        Update: {
          backup_id?: string;
          finished_at?: string | null;
          id?: string;
          mode?: string;
          preflight_result_json?: Json | null;
          requested_at?: string;
          requested_by?: string;
          result_json?: Json | null;
          started_at?: string | null;
          status?: string;
          target_profile_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "restore_jobs_backup_id_fkey";
            columns: ["backup_id"];
            isOneToOne: false;
            referencedRelation: "backup_catalog";
            referencedColumns: ["id"];
          },
        ];
      };
      reusable_blocks: {
        Row: {
          content: Json;
          created_at: string;
          id: string;
          name: string;
          section_type: string;
        };
        Insert: {
          content?: Json;
          created_at?: string;
          id?: string;
          name: string;
          section_type: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          id?: string;
          name?: string;
          section_type?: string;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          is_published: boolean;
          rating: number;
          title: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          rating: number;
          title?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          rating?: number;
          title?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          created_at: string;
          id: string;
          permission_id: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        Insert: {
          created_at?: string;
          id?: string;
          permission_id: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        Update: {
          created_at?: string;
          id?: string;
          permission_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey";
            columns: ["permission_id"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduled_jobs: {
        Row: {
          command: string;
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          is_enabled: boolean;
          jobid: number | null;
          key: string;
          name: string;
          schedule: string;
          updated_at: string;
        };
        Insert: {
          command: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          is_enabled?: boolean;
          jobid?: number | null;
          key: string;
          name: string;
          schedule: string;
          updated_at?: string;
        };
        Update: {
          command?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          is_enabled?: boolean;
          jobid?: number | null;
          key?: string;
          name?: string;
          schedule?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      section_analytics: {
        Row: {
          created_at: string;
          event_type: string;
          id: string;
          metadata: Json | null;
          section_id: string;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          id?: string;
          metadata?: Json | null;
          section_id: string;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          id?: string;
          metadata?: Json | null;
          section_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "section_analytics_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "landing_sections";
            referencedColumns: ["id"];
          },
        ];
      };
      section_versions: {
        Row: {
          content: Json;
          created_at: string;
          custom_css: string | null;
          id: string;
          label: string | null;
          section_id: string;
        };
        Insert: {
          content?: Json;
          created_at?: string;
          custom_css?: string | null;
          id?: string;
          label?: string | null;
          section_id: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          custom_css?: string | null;
          id?: string;
          label?: string | null;
          section_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "section_versions_section_id_fkey";
            columns: ["section_id"];
            isOneToOne: false;
            referencedRelation: "landing_sections";
            referencedColumns: ["id"];
          },
        ];
      };
      seo_settings: {
        Row: {
          meta_description: string | null;
          meta_title: string | null;
          og_image: string | null;
          page: string;
        };
        Insert: {
          meta_description?: string | null;
          meta_title?: string | null;
          og_image?: string | null;
          page: string;
        };
        Update: {
          meta_description?: string | null;
          meta_title?: string | null;
          og_image?: string | null;
          page?: string;
        };
        Relationships: [];
      };
      setting_history: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          id: string;
          new_value: Json | null;
          old_value: Json | null;
          setting_domain: string;
          setting_key: string;
          source: string;
        };
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          setting_domain?: string;
          setting_key: string;
          source?: string;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          id?: string;
          new_value?: Json | null;
          old_value?: Json | null;
          setting_domain?: string;
          setting_key?: string;
          source?: string;
        };
        Relationships: [];
      };
      smtp_settings: {
        Row: {
          created_at: string;
          encryption_type: string | null;
          host: string | null;
          id: string;
          is_active: boolean;
          port: number | null;
          sender_email: string | null;
          sender_name: string | null;
          updated_at: string;
          username: string | null;
        };
        Insert: {
          created_at?: string;
          encryption_type?: string | null;
          host?: string | null;
          id?: string;
          is_active?: boolean;
          port?: number | null;
          sender_email?: string | null;
          sender_name?: string | null;
          updated_at?: string;
          username?: string | null;
        };
        Update: {
          created_at?: string;
          encryption_type?: string | null;
          host?: string | null;
          id?: string;
          is_active?: boolean;
          port?: number | null;
          sender_email?: string | null;
          sender_name?: string | null;
          updated_at?: string;
          username?: string | null;
        };
        Relationships: [];
      };
      social_media_settings: {
        Row: {
          created_at: string;
          id: string;
          platforms: Json;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          platforms?: Json;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          platforms?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_messages: {
        Row: {
          author_id: string | null;
          body: string;
          created_at: string;
          id: string;
          is_internal: boolean;
          ticket_id: string;
        };
        Insert: {
          author_id?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          is_internal?: boolean;
          ticket_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          is_internal?: boolean;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          assigned_to: string | null;
          created_at: string;
          id: string;
          priority: Database["public"]["Enums"]["support_ticket_priority"];
          status: Database["public"]["Enums"]["support_ticket_status"];
          subject: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          priority?: Database["public"]["Enums"]["support_ticket_priority"];
          status?: Database["public"]["Enums"]["support_ticket_status"];
          subject: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          priority?: Database["public"]["Enums"]["support_ticket_priority"];
          status?: Database["public"]["Enums"]["support_ticket_status"];
          subject?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      survey_answers: {
        Row: {
          answer_options: Json | null;
          answer_text: string | null;
          created_at: string;
          id: string;
          question_id: string;
          rating_value: number | null;
          response_id: string;
        };
        Insert: {
          answer_options?: Json | null;
          answer_text?: string | null;
          created_at?: string;
          id?: string;
          question_id: string;
          rating_value?: number | null;
          response_id: string;
        };
        Update: {
          answer_options?: Json | null;
          answer_text?: string | null;
          created_at?: string;
          id?: string;
          question_id?: string;
          rating_value?: number | null;
          response_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_answers_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "survey_questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "survey_answers_response_id_fkey";
            columns: ["response_id"];
            isOneToOne: false;
            referencedRelation: "survey_responses";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_questions: {
        Row: {
          created_at: string;
          id: string;
          options: Json | null;
          question_text: string;
          question_type: Database["public"]["Enums"]["survey_question_type"];
          required: boolean;
          sort_order: number;
          survey_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          options?: Json | null;
          question_text: string;
          question_type?: Database["public"]["Enums"]["survey_question_type"];
          required?: boolean;
          sort_order?: number;
          survey_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          options?: Json | null;
          question_text?: string;
          question_type?: Database["public"]["Enums"]["survey_question_type"];
          required?: boolean;
          sort_order?: number;
          survey_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_questions_survey_id_fkey";
            columns: ["survey_id"];
            isOneToOne: false;
            referencedRelation: "surveys";
            referencedColumns: ["id"];
          },
        ];
      };
      survey_responses: {
        Row: {
          id: string;
          submitted_at: string;
          survey_id: string;
          user_id: string;
        };
        Insert: {
          id?: string;
          submitted_at?: string;
          survey_id: string;
          user_id: string;
        };
        Update: {
          id?: string;
          submitted_at?: string;
          survey_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "survey_responses_survey_id_fkey";
            columns: ["survey_id"];
            isOneToOne: false;
            referencedRelation: "surveys";
            referencedColumns: ["id"];
          },
        ];
      };
      surveys: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          starts_at: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          starts_at?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          starts_at?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      system_modules: {
        Row: {
          assigned_at: string | null;
          assigned_by: string | null;
          created_at: string;
          description: string | null;
          id: string;
          is_core: boolean;
          is_enabled: boolean;
          key: string;
          name: string;
          nav_section: string;
          required_entitlement_key: string | null;
          route_path: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          assigned_at?: string | null;
          assigned_by?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_core?: boolean;
          is_enabled?: boolean;
          key: string;
          name: string;
          nav_section: string;
          required_entitlement_key?: string | null;
          route_path?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          assigned_at?: string | null;
          assigned_by?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          is_core?: boolean;
          is_enabled?: boolean;
          key?: string;
          name?: string;
          nav_section?: string;
          required_entitlement_key?: string | null;
          route_path?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      ui_component_assets: {
        Row: {
          category: string | null;
          description: string;
          id: string;
          imported_at: string;
          imported_by: string | null;
          metadata_json: Json;
          name: string;
          payload_json: Json;
          source: string;
          source_id: string;
          source_slug: string;
          source_type: string;
          source_updated_at: string | null;
          status: string | null;
          tags: string[];
          updated_at: string;
        };
        Insert: {
          category?: string | null;
          description?: string;
          id?: string;
          imported_at?: string;
          imported_by?: string | null;
          metadata_json?: Json;
          name: string;
          payload_json?: Json;
          source?: string;
          source_id: string;
          source_slug: string;
          source_type: string;
          source_updated_at?: string | null;
          status?: string | null;
          tags?: string[];
          updated_at?: string;
        };
        Update: {
          category?: string | null;
          description?: string;
          id?: string;
          imported_at?: string;
          imported_by?: string | null;
          metadata_json?: Json;
          name?: string;
          payload_json?: Json;
          source?: string;
          source_id?: string;
          source_slug?: string;
          source_type?: string;
          source_updated_at?: string | null;
          status?: string | null;
          tags?: string[];
          updated_at?: string;
        };
        Relationships: [];
      };
      user_consents: {
        Row: {
          consent_type_id: string;
          created_at: string;
          granted: boolean;
          granted_at: string | null;
          id: string;
          revoked_at: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          consent_type_id: string;
          created_at?: string;
          granted?: boolean;
          granted_at?: string | null;
          id?: string;
          revoked_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          consent_type_id?: string;
          created_at?: string;
          granted?: boolean;
          granted_at?: string | null;
          id?: string;
          revoked_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_consents_consent_type_id_fkey";
            columns: ["consent_type_id"];
            isOneToOne: false;
            referencedRelation: "consent_types";
            referencedColumns: ["id"];
          },
        ];
      };
      user_draw_favorites: {
        Row: {
          created_at: string;
          game_id: string;
          id: string;
          label: string | null;
          main_numbers: number[];
          special_numbers: number[];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          game_id: string;
          id?: string;
          label?: string | null;
          main_numbers: number[];
          special_numbers?: number[];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          game_id?: string;
          id?: string;
          label?: string | null;
          main_numbers?: number[];
          special_numbers?: number[];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_draw_favorites_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      user_draw_journal: {
        Row: {
          cost: number | null;
          created_at: string;
          game_id: string;
          id: string;
          main_numbers: number[];
          notes: string | null;
          play_date: string | null;
          special_numbers: number[];
          status: string;
          tags: Json;
          title: string;
          updated_at: string;
          user_id: string;
          win_amount: number | null;
        };
        Insert: {
          cost?: number | null;
          created_at?: string;
          game_id: string;
          id?: string;
          main_numbers: number[];
          notes?: string | null;
          play_date?: string | null;
          special_numbers?: number[];
          status?: string;
          tags?: Json;
          title: string;
          updated_at?: string;
          user_id: string;
          win_amount?: number | null;
        };
        Update: {
          cost?: number | null;
          created_at?: string;
          game_id?: string;
          id?: string;
          main_numbers?: number[];
          notes?: string | null;
          play_date?: string | null;
          special_numbers?: number[];
          status?: string;
          tags?: Json;
          title?: string;
          updated_at?: string;
          user_id?: string;
          win_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "user_draw_journal_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      user_draw_transactions: {
        Row: {
          amount: number;
          category: string;
          created_at: string;
          description: string | null;
          id: string;
          journal_entry_id: string | null;
          title: string | null;
          type: string;
          user_id: string;
        };
        Insert: {
          amount: number;
          category?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          journal_entry_id?: string | null;
          title?: string | null;
          type: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          category?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          journal_entry_id?: string | null;
          title?: string | null;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_draw_transactions_journal_entry_id_fkey";
            columns: ["journal_entry_id"];
            isOneToOne: false;
            referencedRelation: "user_draw_journal";
            referencedColumns: ["id"];
          },
        ];
      };
      user_groups: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          created_at: string;
          group_id: string;
          id: string;
          user_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          group_id: string;
          id?: string;
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          group_id?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_groups_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "groups";
            referencedColumns: ["id"];
          },
        ];
      };
      user_plan_entitlements: {
        Row: {
          created_at: string;
          entitlement_keys: string[];
          expires_at: string | null;
          id: string;
          plan_id: string;
          provider_key: string;
          source: string;
          starts_at: string;
          status: string;
          subscription_id: string | null;
          transaction_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          entitlement_keys?: string[];
          expires_at?: string | null;
          id?: string;
          plan_id: string;
          provider_key: string;
          source?: string;
          starts_at?: string;
          status?: string;
          subscription_id?: string | null;
          transaction_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          entitlement_keys?: string[];
          expires_at?: string | null;
          id?: string;
          plan_id?: string;
          provider_key?: string;
          source?: string;
          starts_at?: string;
          status?: string;
          subscription_id?: string | null;
          transaction_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_plan_entitlements_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "payment_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_plan_entitlements_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "payment_subscriptions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_plan_entitlements_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: false;
            referencedRelation: "payment_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      webhook_automation_logs: {
        Row: {
          automation_id: string;
          created_at: string;
          event: string;
          id: string;
          payload: Json | null;
          response_body: string | null;
          response_status: number | null;
          success: boolean;
        };
        Insert: {
          automation_id: string;
          created_at?: string;
          event: string;
          id?: string;
          payload?: Json | null;
          response_body?: string | null;
          response_status?: number | null;
          success?: boolean;
        };
        Update: {
          automation_id?: string;
          created_at?: string;
          event?: string;
          id?: string;
          payload?: Json | null;
          response_body?: string | null;
          response_status?: number | null;
          success?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_automation_logs_automation_id_fkey";
            columns: ["automation_id"];
            isOneToOne: false;
            referencedRelation: "webhook_automations";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_automations: {
        Row: {
          created_at: string;
          event: string;
          headers: Json | null;
          id: string;
          is_active: boolean;
          name: string;
          target_url: string;
        };
        Insert: {
          created_at?: string;
          event: string;
          headers?: Json | null;
          id?: string;
          is_active?: boolean;
          name: string;
          target_url: string;
        };
        Update: {
          created_at?: string;
          event?: string;
          headers?: Json | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          target_url?: string;
        };
        Relationships: [];
      };
      webhook_events: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          is_active: boolean;
          name: string;
          payload_schema_json: Json | null;
          updated_at: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          is_active?: boolean;
          name: string;
          payload_schema_json?: Json | null;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          is_active?: boolean;
          name?: string;
          payload_schema_json?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      webhook_logs: {
        Row: {
          attempt_number: number;
          created_at: string;
          event: string;
          id: string;
          is_success: boolean | null;
          payload: Json | null;
          response_body: string | null;
          response_status: number | null;
          success: boolean;
          webhook_id: string;
        };
        Insert: {
          attempt_number: number;
          created_at?: string;
          event: string;
          id?: string;
          is_success?: boolean | null;
          payload?: Json | null;
          response_body?: string | null;
          response_status?: number | null;
          success?: boolean;
          webhook_id: string;
        };
        Update: {
          attempt_number?: number;
          created_at?: string;
          event?: string;
          id?: string;
          is_success?: boolean | null;
          payload?: Json | null;
          response_body?: string | null;
          response_status?: number | null;
          success?: boolean;
          webhook_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_logs_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
      webhooks: {
        Row: {
          created_at: string;
          created_by: string | null;
          events: Json;
          id: string;
          is_active: boolean;
          name: string;
          retry_count: number;
          secret_ref: string | null;
          timeout_seconds: number;
          updated_at: string;
          url: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          events?: Json;
          id?: string;
          is_active?: boolean;
          name: string;
          retry_count?: number;
          secret_ref?: string | null;
          timeout_seconds?: number;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          events?: Json;
          id?: string;
          is_active?: boolean;
          name?: string;
          retry_count?: number;
          secret_ref?: string | null;
          timeout_seconds?: number;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      workspace_memberships: {
        Row: {
          created_at: string;
          id: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_memberships_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          id: string;
          metadata: Json;
          name: string;
          slug: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          metadata?: Json;
          name: string;
          slug: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          metadata?: Json;
          name?: string;
          slug?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      ai_model_usage_totals: {
        Row: {
          cached_input_tokens: number | null;
          category: string | null;
          cost_native: number | null;
          cost_pln: number | null;
          credits_used: number | null;
          events: number | null;
          input_tokens: number | null;
          last_used_at: string | null;
          model_id: string | null;
          output_tokens: number | null;
          provider_id: string | null;
          requests: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_monthly_provider_cost: {
        Row: {
          cost_base: number | null;
          cost_pln: number | null;
          provider_id: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_provider_usage_totals: {
        Row: {
          cached_input_tokens: number | null;
          cost_pln: number | null;
          credits_used: number | null;
          events: number | null;
          input_tokens: number | null;
          last_used_at: string | null;
          output_tokens: number | null;
          provider_id: string | null;
          requests: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_model_usage_provider_id_fkey";
            columns: ["provider_id"];
            isOneToOne: false;
            referencedRelation: "ai_providers_safe";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_providers_safe: {
        Row: {
          azure_deployment_name: string | null;
          base_url: string | null;
          billing_mode: string | null;
          config: Json | null;
          created_at: string | null;
          created_by: string | null;
          default_currency: string | null;
          description: string | null;
          has_secret: boolean | null;
          id: string | null;
          is_enabled: boolean | null;
          last_connection_checked_at: string | null;
          last_connection_error: string | null;
          last_connection_status: string | null;
          last_failure_at: string | null;
          last_models_sync_at: string | null;
          last_pricing_sync_at: string | null;
          last_success_at: string | null;
          name: string | null;
          organization_id: string | null;
          project_id: string | null;
          provider_type: string | null;
          region: string | null;
          status: string | null;
          updated_at: string | null;
          workspace_id: string | null;
        };
        Insert: {
          azure_deployment_name?: string | null;
          base_url?: never;
          billing_mode?: string | null;
          config?: never;
          created_at?: string | null;
          created_by?: string | null;
          default_currency?: string | null;
          description?: string | null;
          has_secret?: never;
          id?: string | null;
          is_enabled?: boolean | null;
          last_connection_checked_at?: string | null;
          last_connection_error?: never;
          last_connection_status?: string | null;
          last_failure_at?: string | null;
          last_models_sync_at?: string | null;
          last_pricing_sync_at?: string | null;
          last_success_at?: string | null;
          name?: string | null;
          organization_id?: string | null;
          project_id?: string | null;
          provider_type?: string | null;
          region?: string | null;
          status?: string | null;
          updated_at?: string | null;
          workspace_id?: string | null;
        };
        Update: {
          azure_deployment_name?: string | null;
          base_url?: never;
          billing_mode?: string | null;
          config?: never;
          created_at?: string | null;
          created_by?: string | null;
          default_currency?: string | null;
          description?: string | null;
          has_secret?: never;
          id?: string | null;
          is_enabled?: boolean | null;
          last_connection_checked_at?: string | null;
          last_connection_error?: never;
          last_connection_status?: string | null;
          last_failure_at?: string | null;
          last_models_sync_at?: string | null;
          last_pricing_sync_at?: string | null;
          last_success_at?: string | null;
          name?: string | null;
          organization_id?: string | null;
          project_id?: string | null;
          provider_type?: string | null;
          region?: string | null;
          status?: string | null;
          updated_at?: string | null;
          workspace_id?: string | null;
        };
        Relationships: [];
      };
      auth_providers_safe: {
        Row: {
          display_order: number | null;
          id: string | null;
          is_configured: boolean | null;
          is_enabled: boolean | null;
          provider_name: string | null;
          provider_type: string | null;
        };
        Insert: {
          display_order?: number | null;
          id?: string | null;
          is_configured?: never;
          is_enabled?: boolean | null;
          provider_name?: string | null;
          provider_type?: string | null;
        };
        Update: {
          display_order?: number | null;
          id?: string | null;
          is_configured?: never;
          is_enabled?: boolean | null;
          provider_name?: string | null;
          provider_type?: string | null;
        };
        Relationships: [];
      };
      public_forms: {
        Row: {
          fields: Json | null;
          id: string | null;
          is_active: boolean | null;
          name: string | null;
          slug: string | null;
          submit_button_text: string | null;
          success_message: string | null;
        };
        Insert: {
          fields?: Json | null;
          id?: string | null;
          is_active?: boolean | null;
          name?: string | null;
          slug?: string | null;
          submit_button_text?: string | null;
          success_message?: string | null;
        };
        Update: {
          fields?: Json | null;
          id?: string | null;
          is_active?: boolean | null;
          name?: string | null;
          slug?: string | null;
          submit_button_text?: string | null;
          success_message?: string | null;
        };
        Relationships: [];
      };
      qualified_draw_results: {
        Row: {
          draw_date: string | null;
          draw_system_id: number | null;
          game_id: string | null;
          id: string | null;
          main_numbers: number[] | null;
          source_ref: string | null;
          source_type: string | null;
          special_numbers: number[] | null;
          synced_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          draw_date?: string | null;
          draw_system_id?: number | null;
          game_id?: string | null;
          id?: string | null;
          main_numbers?: number[] | null;
          source_ref?: string | null;
          source_type?: string | null;
          special_numbers?: number[] | null;
          synced_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          draw_date?: string | null;
          draw_system_id?: number | null;
          game_id?: string | null;
          id?: string | null;
          main_numbers?: number[] | null;
          source_ref?: string | null;
          source_type?: string | null;
          special_numbers?: number[] | null;
          synced_at?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "draw_results_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "draw_games";
            referencedColumns: ["id"];
          },
        ];
      };
      smtp_settings_safe: {
        Row: {
          created_at: string | null;
          encryption_type: string | null;
          host: string | null;
          id: string | null;
          is_active: boolean | null;
          port: number | null;
          sender_email: string | null;
          sender_name: string | null;
          updated_at: string | null;
          username: string | null;
        };
        Insert: {
          created_at?: string | null;
          encryption_type?: string | null;
          host?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          port?: number | null;
          sender_email?: string | null;
          sender_name?: string | null;
          updated_at?: string | null;
          username?: string | null;
        };
        Update: {
          created_at?: string | null;
          encryption_type?: string | null;
          host?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          port?: number | null;
          sender_email?: string | null;
          sender_name?: string | null;
          updated_at?: string | null;
          username?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      advance_draw_lab: {
        Args: { p_game: string; p_last: string; p_picks: Json };
        Returns: string;
      };
      ai_activity: { Args: { p_from: string; p_to: string }; Returns: Json };
      ai_fx_pln: { Args: { p_at: string; p_currency: string }; Returns: number };
      ai_price_quote: {
        Args: { p_at: string; p_model: string; p_provider: string };
        Returns: Json;
      };
      anonymize_user: { Args: { _user_id: string }; Returns: undefined };
      check_draw_schedule_gaps: { Args: { p_as_of?: string }; Returns: Json };
      check_draw_set: {
        Args: { p_favorite: boolean; p_id: string };
        Returns: Json;
      };
      check_draw_workers: { Args: { p_active: string[] }; Returns: number };
      check_user_active: { Args: { _user_id: string }; Returns: boolean };
      claim_ai_request: {
        Args: { p_key: string; p_user: string };
        Returns: boolean;
      };
      claim_backup_deletion: {
        Args: {
          p_checksum: string;
          p_id: string;
          p_path: string;
          p_source: string;
        };
        Returns: string;
      };
      claim_draw_analysis: { Args: never; Returns: Json };
      claim_email_batch: {
        Args: { _limit?: number };
        Returns: {
          attempts: number;
          body_html: string | null;
          body_text: string;
          context: string;
          created_at: string;
          id: string;
          last_error: string | null;
          max_attempts: number;
          sent_at: string | null;
          status: string;
          subject: string;
          to_email: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "email_outbox";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_rate_limit: {
        Args: {
          _bucket: string;
          _key: string;
          _max_requests: number;
          _window_seconds: number;
        };
        Returns: {
          allowed: boolean;
          retry_after_seconds: number;
        }[];
      };
      cleanup_sent_email_outbox: {
        Args: { _older_than_days?: number };
        Returns: number;
      };
      commit_ai_pricing_sync: {
        Args: {
          p_actor: string;
          p_job: string;
          p_prices: Json;
          p_provider: string;
          p_version: string;
        };
        Returns: Json;
      };
      compute_all_draw_statistics: { Args: never; Returns: string[] };
      compute_draw_gaps: { Args: { p_game_id: string }; Returns: Json };
      compute_draw_statistics: {
        Args: { p_game_id: string; p_snapshot_type?: string };
        Returns: string;
      };
      confirm_newsletter: { Args: { _token: string }; Returns: boolean };
      create_support_ticket: {
        Args: { _body: string; _subject: string };
        Returns: string;
      };
      cron_delete_job: { Args: { _id: string }; Returns: undefined };
      cron_schedule_job: {
        Args: {
          _command: string;
          _description: string;
          _key: string;
          _name: string;
          _schedule: string;
        };
        Returns: string;
      };
      cron_set_job_enabled: {
        Args: { _enabled: boolean; _id: string };
        Returns: undefined;
      };
      delete_ai_provider_secret: {
        Args: { p_provider_id: string };
        Returns: undefined;
      };
      draw_review_count: {
        Args: {
          snapshot: Database["public"]["Tables"]["draw_stats_snapshots"]["Row"];
        };
        Returns: number;
      };
      draw_sync_health: { Args: never; Returns: Json };
      draw_wallet_summary: { Args: never; Returns: Json };
      email_outbox_stats: {
        Args: never;
        Returns: {
          count: number;
          status: string;
        }[];
      };
      enforce_session_policy: { Args: never; Returns: undefined };
      export_my_data: { Args: never; Returns: Json };
      export_survey_csv: { Args: { _survey_id: string }; Returns: string };
      finish_ai_attempt: {
        Args: {
          p_cached: number;
          p_category: string;
          p_id: string;
          p_input: number;
          p_outcome: string;
          p_output: number;
        };
        Returns: string;
      };
      finish_backup_deletion: {
        Args: {
          p_actor: string;
          p_id: string;
          p_ip: unknown;
          p_outcome: string;
          p_scheduled: boolean;
          p_token: string;
          p_user_agent: string;
        };
        Returns: boolean;
      };
      get_active_entitlement_keys: {
        Args: { _user_id: string };
        Returns: string[];
      };
      get_active_models: {
        Args: { p_category: string };
        Returns: {
          display_name: string;
          model_id: string;
          params: Json;
          priority: number;
          provider_id: string;
          registered_model_id: string;
        }[];
      };
      get_ai_provider_api_key_for_runtime: {
        Args: { p_provider_id: string };
        Returns: string;
      };
      get_public_analytics_config: {
        Args: never;
        Returns: {
          enabled: boolean;
          gtm_container_id: string;
        }[];
      };
      get_public_branding_theme_typography: { Args: never; Returns: Json };
      get_public_tables: {
        Args: never;
        Returns: {
          table_name: string;
        }[];
      };
      get_scheduler_actor: { Args: { p_scope: string }; Returns: string };
      get_session_policy: { Args: never; Returns: Json };
      get_setup_status: { Args: never; Returns: boolean };
      get_smtp_password_for_runtime: { Args: never; Returns: string };
      get_survey_results: {
        Args: { _survey_id: string };
        Returns: {
          choice_counts: Json;
          question_id: string;
          question_text: string;
          question_type: Database["public"]["Enums"]["survey_question_type"];
          rating_avg: number;
          rating_distribution: Json;
          sort_order: number;
          text_answers: string;
          total_answers: number;
        }[];
      };
      get_user_survey_response: {
        Args: { _survey_id: string };
        Returns: {
          answers: Json;
          response_id: string;
        }[];
      };
      get_webhook_secret: { Args: { _secret_ref: string }; Returns: string };
      grant_user_plan: {
        Args: { _expires_at?: string; _plan_id: string; _user_id: string };
        Returns: string;
      };
      has_permission: {
        Args: { _permission: string; _user_id: string };
        Returns: boolean;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_admin: { Args: { _user_id: string }; Returns: boolean };
      is_admin_or_super_admin: { Args: { uid: string }; Returns: boolean };
      is_feature_enabled: {
        Args: { _flag_key: string; _user_id?: string };
        Returns: boolean;
      };
      list_active_announcements: {
        Args: { _user_id?: string };
        Returns: {
          body: string;
          created_at: string;
          id: string;
          severity: Database["public"]["Enums"]["announcement_severity"];
          title: string;
        }[];
      };
      list_announcement_recipient_emails: {
        Args: { _id: string };
        Returns: {
          email: string;
        }[];
      };
      list_email_outbox: {
        Args: { _limit?: number; _status?: string };
        Returns: {
          attempts: number;
          context: string;
          created_at: string;
          id: string;
          last_error: string;
          max_attempts: number;
          sent_at: string;
          status: string;
          subject: string;
          to_email: string;
        }[];
      };
      list_job_runs: {
        Args: { _id: string; _limit?: number };
        Returns: {
          end_time: string;
          return_message: string;
          runid: number;
          start_time: string;
          status: string;
        }[];
      };
      list_support_tickets: {
        Args: { _limit?: number };
        Returns: {
          assigned_to: string;
          assignee_email: string;
          created_at: string;
          id: string;
          last_message_at: string;
          message_count: number;
          priority: Database["public"]["Enums"]["support_ticket_priority"];
          requester_email: string;
          requester_name: string;
          status: Database["public"]["Enums"]["support_ticket_status"];
          subject: string;
          updated_at: string;
          user_id: string;
        }[];
      };
      list_surveys_with_stats: {
        Args: { _limit?: number };
        Returns: {
          created_at: string;
          created_by: string;
          description: string;
          ends_at: string;
          id: string;
          is_active: boolean;
          question_count: number;
          response_count: number;
          starts_at: string;
          title: string;
          updated_at: string;
        }[];
      };
      list_user_subscriptions: {
        Args: { _limit?: number };
        Returns: {
          entitlement_keys: string[];
          expires_at: string;
          id: string;
          plan_id: string;
          plan_name: string;
          source: string;
          starts_at: string;
          status: string;
          user_email: string;
          user_id: string;
          user_name: string;
        }[];
      };
      log_audit_event: {
        Args: {
          _action: string;
          _details?: Json;
          _entity_id?: string;
          _entity_type?: string;
          _ip_address?: string;
        };
        Returns: string;
      };
      log_audit_event_as: {
        Args: {
          _action: string;
          _actor_id: string;
          _details?: Json;
          _entity_id?: string;
          _entity_type?: string;
          _ip_address?: string;
        };
        Returns: string;
      };
      mark_profile_last_login: { Args: never; Returns: undefined };
      mutate_ai_provider: {
        Args: {
          p_action: string;
          p_actor: string;
          p_id: string;
          p_secret: string;
          p_values: Json;
        };
        Returns: string;
      };
      page_counts: {
        Args: never;
        Returns: {
          clicks: number;
          page: string;
          sessions: number;
          views: number;
        }[];
      };
      process_account_erasure: {
        Args: { actor: string; finalize: boolean; rid: string };
        Returns: Json;
      };
      read_mfa_settings: { Args: never; Returns: Record<string, unknown> };
      record_ai_model_usage: {
        Args: {
          p_cached_input_tokens?: number;
          p_category?: string;
          p_cost_native?: number;
          p_credits_used?: number;
          p_currency?: string;
          p_external_ref?: string;
          p_input_tokens?: number;
          p_model_id: string;
          p_occurred_at?: string;
          p_output_tokens?: number;
          p_provider_id: string;
          p_requests?: number;
          p_source?: string;
        };
        Returns: string;
      };
      record_restore_drill_audit: {
        Args: {
          _backup_id_hash: string;
          _cleanup_result: string;
          _duration_ms: number;
          _run_id: string;
          _stage: string;
          _status: string;
        };
        Returns: undefined;
      };
      refresh_draw_lab_reports: { Args: never; Returns: undefined };
      reorder_ai_models: {
        Args: { p_actor: string; p_category: string; p_ordered_ids: string[] };
        Returns: number;
      };
      replace_ai_model_pricing: {
        Args: {
          p_actor: string;
          p_model: string;
          p_prices: Json;
          p_provider: string;
        };
        Returns: number;
      };
      request_account_erasure: { Args: never; Returns: string };
      request_newsletter: {
        Args: { _email: string; _origin: string; _token: string };
        Returns: undefined;
      };
      reserve_ai_attempt: {
        Args: {
          p_bytes: number;
          p_feature: string;
          p_max: number;
          p_model: string;
          p_provider: string;
          p_reason: string;
        };
        Returns: Json;
      };
      reserve_lab_attempt: {
        Args: {
          p_bytes: number;
          p_feature: string;
          p_max: number;
          p_model: string;
          p_provider: string;
          p_reason: string;
        };
        Returns: Json;
      };
      retry_failed_emails: { Args: { _id?: string }; Returns: number };
      revoke_user_plan: { Args: { _id: string }; Returns: undefined };
      safe_ai_config: { Args: { cfg: Json }; Returns: Json };
      section_counts: {
        Args: never;
        Returns: {
          clicks: number;
          section_id: string;
          views: number;
        }[];
      };
      session_access_allowed: { Args: never; Returns: boolean };
      set_data_request_status: {
        Args: {
          _id: string;
          _notes?: string;
          _status: Database["public"]["Enums"]["data_request_status"];
        };
        Returns: undefined;
      };
      set_default_backup_template: {
        Args: {
          p_actor: string;
          p_app_version: string;
          p_backup_id: string;
          p_db_schema_version: string;
          p_ip: unknown;
          p_user_agent: string;
        };
        Returns: Json;
      };
      set_mfa_setting: {
        Args: { _key: string; _value: boolean };
        Returns: Json;
      };
      submit_survey: {
        Args: { _answers: Json; _survey_id: string };
        Returns: string;
      };
      update_smtp_settings: {
        Args: {
          _encryption_type: string;
          _host: string;
          _id: string;
          _is_active: boolean;
          _password: string;
          _port: number;
          _sender_email: string;
          _sender_name: string;
          _username: string;
        };
        Returns: undefined;
      };
      upsert_ai_provider_secret: {
        Args: { p_provider_id: string; p_secret: string };
        Returns: undefined;
      };
    };
    Enums: {
      announcement_audience: "all" | "role" | "group";
      announcement_severity: "info" | "warning" | "critical";
      app_role: "super_admin" | "admin" | "user";
      data_request_status: "pending" | "processing" | "completed" | "rejected";
      data_request_type: "export" | "erasure";
      profile_account_status: "active" | "inactive" | "suspended" | "invited";
      support_ticket_priority: "low" | "normal" | "high" | "urgent";
      support_ticket_status: "open" | "pending" | "resolved" | "closed";
      survey_question_type: "text" | "single_choice" | "multiple_choice" | "rating";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      announcement_audience: ["all", "role", "group"],
      announcement_severity: ["info", "warning", "critical"],
      app_role: ["super_admin", "admin", "user"],
      data_request_status: ["pending", "processing", "completed", "rejected"],
      data_request_type: ["export", "erasure"],
      profile_account_status: ["active", "inactive", "suspended", "invited"],
      support_ticket_priority: ["low", "normal", "high", "urgent"],
      support_ticket_status: ["open", "pending", "resolved", "closed"],
      survey_question_type: ["text", "single_choice", "multiple_choice", "rating"],
    },
  },
} as const;
