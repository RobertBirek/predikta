export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      // Compatibility fallback until the generated types are refreshed from the live DB.
      [key: string]: {
        Row: Record<string, unknown>
        Insert: Record<string, unknown>
        Update: Record<string, unknown>
        Relationships: unknown[]
      }

      ai_model_pricing: {
        Row: {
          created_at: string
          currency: string
          fx_rate: number | null
          fx_rate_date: string | null
          id: string
          model_id: string
          price: number
          price_pln: number | null
          provider_id: string
          raw_pricing: Json
          source: string
          source_url: string | null
          unit_type: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          currency?: string
          fx_rate?: number | null
          fx_rate_date?: string | null
          id?: string
          model_id: string
          price?: number
          price_pln?: number | null
          provider_id: string
          raw_pricing?: Json
          source?: string
          source_url?: string | null
          unit_type: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          currency?: string
          fx_rate?: number | null
          fx_rate_date?: string | null
          id?: string
          model_id?: string
          price?: number
          price_pln?: number | null
          provider_id?: string
          raw_pricing?: Json
          source?: string
          source_url?: string | null
          unit_type?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_model_pricing_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_model_pricing_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_budgets: {
        Row: {
          budget_amount: number | null
          budget_amount_pln: number | null
          currency: string
          current_usage_amount: number
          current_usage_pln: number
          hard_limit_enabled: boolean
          id: string
          period: string
          period_ends_at: string | null
          period_started_at: string | null
          provider_id: string
          updated_at: string
          warning_threshold_percent: number
        }
        Insert: {
          budget_amount?: number | null
          budget_amount_pln?: number | null
          currency?: string
          current_usage_amount?: number
          current_usage_pln?: number
          hard_limit_enabled?: boolean
          id?: string
          period?: string
          period_ends_at?: string | null
          period_started_at?: string | null
          provider_id: string
          updated_at?: string
          warning_threshold_percent?: number
        }
        Update: {
          budget_amount?: number | null
          budget_amount_pln?: number | null
          currency?: string
          current_usage_amount?: number
          current_usage_pln?: number
          hard_limit_enabled?: boolean
          id?: string
          period?: string
          period_ends_at?: string | null
          period_started_at?: string | null
          provider_id?: string
          updated_at?: string
          warning_threshold_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_budgets_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_budgets_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_models: {
        Row: {
          capabilities: Json
          context_window: number | null
          created_at: string
          display_name: string
          first_seen_at: string
          id: string
          is_available: boolean
          is_default: boolean
          last_seen_at: string
          lifecycle_status: string
          max_output_tokens: number | null
          modalities: Json
          model_id: string
          provider_id: string
          raw_metadata: Json
          supports_json: boolean
          supports_tools: boolean
          supports_vision: boolean
          updated_at: string
        }
        Insert: {
          capabilities?: Json
          context_window?: number | null
          created_at?: string
          display_name?: string
          first_seen_at?: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          last_seen_at?: string
          lifecycle_status?: string
          max_output_tokens?: number | null
          modalities?: Json
          model_id: string
          provider_id: string
          raw_metadata?: Json
          supports_json?: boolean
          supports_tools?: boolean
          supports_vision?: boolean
          updated_at?: string
        }
        Update: {
          capabilities?: Json
          context_window?: number | null
          created_at?: string
          display_name?: string
          first_seen_at?: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          last_seen_at?: string
          lifecycle_status?: string
          max_output_tokens?: number | null
          modalities?: Json
          model_id?: string
          provider_id?: string
          raw_metadata?: Json
          supports_json?: boolean
          supports_tools?: boolean
          supports_vision?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_models_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_models_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_sync_jobs: {
        Row: {
          created_at: string
          created_by: string | null
          error_code: string | null
          error_message: string | null
          finished_at: string | null
          id: string
          job_type: string
          provider_id: string | null
          result: Json
          started_at: string | null
          status: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          error_code?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_type: string
          provider_id?: string | null
          result?: Json
          started_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          error_code?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_type?: string
          provider_id?: string | null
          result?: Json
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_sync_jobs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_sync_jobs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_usage_snapshots: {
        Row: {
          captured_at: string
          credits_used: number | null
          currency: string | null
          id: string
          input_tokens: number
          output_tokens: number
          provider_id: string
          raw_usage: Json
          requests_count: number
          source: string
          total_usage_amount: number | null
          total_usage_pln: number | null
        }
        Insert: {
          captured_at?: string
          credits_used?: number | null
          currency?: string | null
          id?: string
          input_tokens?: number
          output_tokens?: number
          provider_id: string
          raw_usage?: Json
          requests_count?: number
          source: string
          total_usage_amount?: number | null
          total_usage_pln?: number | null
        }
        Update: {
          captured_at?: string
          credits_used?: number | null
          currency?: string | null
          id?: string
          input_tokens?: number
          output_tokens?: number
          provider_id?: string
          raw_usage?: Json
          requests_count?: number
          source?: string
          total_usage_amount?: number | null
          total_usage_pln?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_usage_snapshots_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_usage_snapshots_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_providers: {
        Row: {
          azure_deployment_name: string | null
          base_url: string | null
          config: Json
          created_at: string
          created_by: string | null
          default_currency: string
          description: string
          id: string
          is_enabled: boolean
          last_connection_checked_at: string | null
          last_connection_error: string | null
          last_connection_status: string | null
          last_failure_at: string | null
          last_models_sync_at: string | null
          last_pricing_sync_at: string | null
          last_success_at: string | null
          name: string
          organization_id: string | null
          project_id: string | null
          provider_type: string
          region: string | null
          secret_ref: string | null
          status: string
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          azure_deployment_name?: string | null
          base_url?: string | null
          config?: Json
          created_at?: string
          created_by?: string | null
          default_currency?: string
          description?: string
          id?: string
          is_enabled?: boolean
          last_connection_checked_at?: string | null
          last_connection_error?: string | null
          last_connection_status?: string | null
          last_failure_at?: string | null
          last_models_sync_at?: string | null
          last_pricing_sync_at?: string | null
          last_success_at?: string | null
          name: string
          organization_id?: string | null
          project_id?: string | null
          provider_type: string
          region?: string | null
          secret_ref?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          azure_deployment_name?: string | null
          base_url?: string | null
          config?: Json
          created_at?: string
          created_by?: string | null
          default_currency?: string
          description?: string
          id?: string
          is_enabled?: boolean
          last_connection_checked_at?: string | null
          last_connection_error?: string | null
          last_connection_status?: string | null
          last_failure_at?: string | null
          last_models_sync_at?: string | null
          last_pricing_sync_at?: string | null
          last_success_at?: string | null
          name?: string
          organization_id?: string | null
          project_id?: string | null
          provider_type?: string
          region?: string | null
          secret_ref?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      app_releases: {
        Row: {
          app_version: string
          backup_format_version: string
          created_at: string
          db_schema_version: string
          git_commit: string | null
          id: string
        }
        Insert: {
          app_version: string
          backup_format_version: string
          created_at?: string
          db_schema_version: string
          git_commit?: string | null
          id?: string
        }
        Update: {
          app_version?: string
          backup_format_version?: string
          created_at?: string
          db_schema_version?: string
          git_commit?: string | null
          id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      app_setup_config: {
        Row: {
          created_at: string
          db_type: string
          external_db_name: string | null
          external_host: string | null
          external_port: number | null
          id: string
          initialized_at: string | null
          is_initialized: boolean
          supabase_url: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          db_type?: string
          external_db_name?: string | null
          external_host?: string | null
          external_port?: number | null
          id?: string
          initialized_at?: string | null
          is_initialized?: boolean
          supabase_url?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          db_type?: string
          external_db_name?: string | null
          external_host?: string | null
          external_port?: number | null
          id?: string
          initialized_at?: string | null
          is_initialized?: boolean
          supabase_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          user_id?: string
        }
        Relationships: []
      }
      auth_providers: {
        Row: {
          config: Json
          created_at: string
          display_order: number
          id: string
          is_enabled: boolean
          provider_name: string
          provider_type: string
          updated_at: string
        }
        Insert: {
          config?: Json
          created_at?: string
          display_order?: number
          id?: string
          is_enabled?: boolean
          provider_name: string
          provider_type: string
          updated_at?: string
        }
        Update: {
          config?: Json
          created_at?: string
          display_order?: number
          id?: string
          is_enabled?: boolean
          provider_name?: string
          provider_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      backup_catalog: {
        Row: {
          app_version: string
          backup_key: string
          backup_type: string
          checksum_sha256: string | null
          created_at: string
          created_by: string | null
          db_schema_version: string
          id: string
          includes_data: boolean
          includes_roles: boolean
          includes_schema: boolean
          includes_storage: boolean
          is_default_template: boolean
          label: string
          manifest_json: Json
          size_bytes: number | null
          source_kind: string
          storage_path: string
        }
        Insert: {
          app_version: string
          backup_key: string
          backup_type?: string
          checksum_sha256?: string | null
          created_at?: string
          created_by?: string | null
          db_schema_version: string
          id?: string
          includes_data?: boolean
          includes_roles?: boolean
          includes_schema?: boolean
          includes_storage?: boolean
          is_default_template?: boolean
          label: string
          manifest_json?: Json
          size_bytes?: number | null
          source_kind: string
          storage_path: string
        }
        Update: {
          app_version?: string
          backup_key?: string
          backup_type?: string
          checksum_sha256?: string | null
          created_at?: string
          created_by?: string | null
          db_schema_version?: string
          id?: string
          includes_data?: boolean
          includes_roles?: boolean
          includes_schema?: boolean
          includes_storage?: boolean
          is_default_template?: boolean
          label?: string
          manifest_json?: Json
          size_bytes?: number | null
          source_kind?: string
          storage_path?: string
        }
        Relationships: []
      }
      branding_settings: {
        Row: {
          app_description: string | null
          app_name: string
          background_color: string | null
          border_color: string | null
          border_radius: string | null
          box_shadow: string | null
          box_shadow_color: string | null
          chart_1_color: string | null
          chart_2_color: string | null
          chart_3_color: string | null
          chart_4_color: string | null
          chart_5_color: string | null
          created_at: string
          custom_css: string | null
          dark_background_color: string | null
          dark_border_color: string | null
          dark_box_shadow_color: string | null
          dark_chart_1_color: string | null
          dark_chart_2_color: string | null
          dark_chart_3_color: string | null
          dark_chart_4_color: string | null
          dark_chart_5_color: string | null
          dark_destructive_color: string | null
          dark_foreground_color: string | null
          dark_muted_color: string | null
          dark_primary_color: string | null
          dark_secondary_color: string | null
          dark_sidebar_active_color: string | null
          dark_sidebar_color: string | null
          dark_sidebar_foreground_active_color: string | null
          dark_sidebar_foreground_color: string | null
          dark_sidebar_foreground_hover_color: string | null
          dark_sidebar_hover_color: string | null
          dark_sidebar_muted_foreground_color: string | null
          default_theme: string
          destructive_color: string | null
          favicon_url: string | null
          foreground_color: string | null
          id: string
          logo_dark_square_url: string | null
          logo_dark_url: string | null
          logo_horizontal_url: string | null
          logo_square_url: string | null
          muted_color: string | null
          primary_color: string | null
          secondary_color: string | null
          sidebar_active_color: string | null
          sidebar_color: string | null
          sidebar_foreground_active_color: string | null
          sidebar_foreground_color: string | null
          sidebar_foreground_hover_color: string | null
          sidebar_hover_color: string | null
          sidebar_muted_foreground_color: string | null
          updated_at: string
        }
        Insert: {
          app_description?: string | null
          app_name?: string
          background_color?: string | null
          border_color?: string | null
          border_radius?: string | null
          box_shadow?: string | null
          box_shadow_color?: string | null
          chart_1_color?: string | null
          chart_2_color?: string | null
          chart_3_color?: string | null
          chart_4_color?: string | null
          chart_5_color?: string | null
          created_at?: string
          custom_css?: string | null
          dark_background_color?: string | null
          dark_border_color?: string | null
          dark_box_shadow_color?: string | null
          dark_chart_1_color?: string | null
          dark_chart_2_color?: string | null
          dark_chart_3_color?: string | null
          dark_chart_4_color?: string | null
          dark_chart_5_color?: string | null
          dark_destructive_color?: string | null
          dark_foreground_color?: string | null
          dark_muted_color?: string | null
          dark_primary_color?: string | null
          dark_secondary_color?: string | null
          dark_sidebar_active_color?: string | null
          dark_sidebar_color?: string | null
          dark_sidebar_foreground_active_color?: string | null
          dark_sidebar_foreground_color?: string | null
          dark_sidebar_foreground_hover_color?: string | null
          dark_sidebar_hover_color?: string | null
          dark_sidebar_muted_foreground_color?: string | null
          default_theme?: string
          destructive_color?: string | null
          favicon_url?: string | null
          foreground_color?: string | null
          id?: string
          logo_dark_square_url?: string | null
          logo_dark_url?: string | null
          logo_horizontal_url?: string | null
          logo_square_url?: string | null
          muted_color?: string | null
          primary_color?: string | null
          secondary_color?: string | null
          sidebar_active_color?: string | null
          sidebar_color?: string | null
          sidebar_foreground_active_color?: string | null
          sidebar_foreground_color?: string | null
          sidebar_foreground_hover_color?: string | null
          sidebar_hover_color?: string | null
          sidebar_muted_foreground_color?: string | null
          updated_at?: string
        }
        Update: {
          app_description?: string | null
          app_name?: string
          background_color?: string | null
          border_color?: string | null
          border_radius?: string | null
          box_shadow?: string | null
          box_shadow_color?: string | null
          chart_1_color?: string | null
          chart_2_color?: string | null
          chart_3_color?: string | null
          chart_4_color?: string | null
          chart_5_color?: string | null
          created_at?: string
          custom_css?: string | null
          dark_background_color?: string | null
          dark_border_color?: string | null
          dark_box_shadow_color?: string | null
          dark_chart_1_color?: string | null
          dark_chart_2_color?: string | null
          dark_chart_3_color?: string | null
          dark_chart_4_color?: string | null
          dark_chart_5_color?: string | null
          dark_destructive_color?: string | null
          dark_foreground_color?: string | null
          dark_muted_color?: string | null
          dark_primary_color?: string | null
          dark_secondary_color?: string | null
          dark_sidebar_active_color?: string | null
          dark_sidebar_color?: string | null
          dark_sidebar_foreground_active_color?: string | null
          dark_sidebar_foreground_color?: string | null
          dark_sidebar_foreground_hover_color?: string | null
          dark_sidebar_hover_color?: string | null
          dark_sidebar_muted_foreground_color?: string | null
          default_theme?: string
          destructive_color?: string | null
          favicon_url?: string | null
          foreground_color?: string | null
          id?: string
          logo_dark_square_url?: string | null
          logo_dark_url?: string | null
          logo_horizontal_url?: string | null
          logo_square_url?: string | null
          muted_color?: string | null
          primary_color?: string | null
          secondary_color?: string | null
          sidebar_active_color?: string | null
          sidebar_color?: string | null
          sidebar_foreground_active_color?: string | null
          sidebar_foreground_color?: string | null
          sidebar_foreground_hover_color?: string | null
          sidebar_hover_color?: string | null
          sidebar_muted_foreground_color?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      branding_themes: {
        Row: {
          border_radius: string | null
          box_shadow: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_default: boolean
          name: string
          overrides_json: Json
          source: string | null
          source_meta: Json
          spacing_json: Json
          tokens_json: Json
          typography_json: Json
          updated_at: string
        }
        Insert: {
          border_radius?: string | null
          box_shadow?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          overrides_json?: Json
          source?: string | null
          source_meta?: Json
          spacing_json?: Json
          tokens_json?: Json
          typography_json?: Json
          updated_at?: string
        }
        Update: {
          border_radius?: string | null
          box_shadow?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          overrides_json?: Json
          source?: string | null
          source_meta?: Json
          spacing_json?: Json
          tokens_json?: Json
          typography_json?: Json
          updated_at?: string
        }
        Relationships: []
      }
      connection_profiles_meta: {
        Row: {
          created_at: string
          db_host: string | null
          db_name: string | null
          id: string
          is_active: boolean
          is_system: boolean
          kind: string
          label: string
          project_ref: string | null
          supabase_url: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          db_host?: string | null
          db_name?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          kind: string
          label: string
          project_ref?: string | null
          supabase_url?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          db_host?: string | null
          db_name?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          kind?: string
          label?: string
          project_ref?: string | null
          supabase_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          code: string
          created_at: string
          html_body: string
          id: string
          is_active: boolean
          name: string
          plain_text_body: string
          slug: string
          subject: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          html_body?: string
          id?: string
          is_active?: boolean
          name: string
          plain_text_body?: string
          slug: string
          subject?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          html_body?: string
          id?: string
          is_active?: boolean
          name?: string
          plain_text_body?: string
          slug?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      legal_document_acceptances: {
        Row: {
          accepted_at: string
          accepted_ip: string | null
          document_id: string
          document_key: string
          id: string
          user_agent: string | null
          user_id: string
          version: string
        }
        Insert: {
          accepted_at?: string
          accepted_ip?: string | null
          document_id: string
          document_key: string
          id?: string
          user_agent?: string | null
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          accepted_ip?: string | null
          document_id?: string
          document_key?: string
          id?: string
          user_agent?: string | null
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_document_acceptances_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "legal_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_documents: {
        Row: {
          content_markdown: string
          created_at: string
          created_by: string | null
          document_key: string
          id: string
          is_required: boolean
          published_at: string | null
          show_on_auth: boolean
          show_on_frontpage: boolean
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          version: string
        }
        Insert: {
          content_markdown?: string
          created_at?: string
          created_by?: string | null
          document_key: string
          id?: string
          is_required?: boolean
          published_at?: string | null
          show_on_auth?: boolean
          show_on_frontpage?: boolean
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          version: string
        }
        Update: {
          content_markdown?: string
          created_at?: string
          created_by?: string | null
          document_key?: string
          id?: string
          is_required?: boolean
          published_at?: string | null
          show_on_auth?: boolean
          show_on_frontpage?: boolean
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: string
        }
        Relationships: []
      }
      feature_flags: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_enabled: boolean
          key: string
          name: string
          rollout_percentage: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          key: string
          name: string
          rollout_percentage?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_enabled?: boolean
          key?: string
          name?: string
          rollout_percentage?: number
          updated_at?: string
        }
        Relationships: []
      }
      fx_rates: {
        Row: {
          base_currency: string
          created_at: string
          id: string
          quote_currency: string
          rate: number
          rate_date: string
          raw_payload: Json
          source: string
        }
        Insert: {
          base_currency: string
          created_at?: string
          id?: string
          quote_currency?: string
          rate: number
          rate_date: string
          raw_payload?: Json
          source?: string
        }
        Update: {
          base_currency?: string
          created_at?: string
          id?: string
          quote_currency?: string
          rate?: number
          rate_date?: string
          raw_payload?: Json
          source?: string
        }
        Relationships: []
      }
      groups: {
        Row: {
          created_by: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug?: string
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      migration_jobs: {
        Row: {
          cutover_result_json: Json | null
          finished_at: string | null
          freeze_writes: boolean
          id: string
          includes_storage: boolean
          preflight_result_json: Json | null
          requested_at: string
          requested_by: string | null
          source_kind: string | null
          source_profile_ref: string | null
          started_at: string | null
          status: string
          target_kind: string | null
          target_profile_ref: string | null
        }
        Insert: {
          cutover_result_json?: Json | null
          finished_at?: string | null
          freeze_writes?: boolean
          id?: string
          includes_storage?: boolean
          preflight_result_json?: Json | null
          requested_at?: string
          requested_by?: string | null
          source_kind?: string | null
          source_profile_ref?: string | null
          started_at?: string | null
          status?: string
          target_kind?: string | null
          target_profile_ref?: string | null
        }
        Update: {
          cutover_result_json?: Json | null
          finished_at?: string | null
          freeze_writes?: boolean
          id?: string
          includes_storage?: boolean
          preflight_result_json?: Json | null
          requested_at?: string
          requested_by?: string | null
          source_kind?: string | null
          source_profile_ref?: string | null
          started_at?: string | null
          status?: string
          target_kind?: string | null
          target_profile_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "migration_jobs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string
          read_at?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          message?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      permissions: {
        Row: {
          category: string
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
        }
        Insert: {
          category?: string
          code: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          category?: string
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          account_status: 'active' | 'inactive' | 'suspended' | 'invited' | null
          address: string | null
          address_line_1: string | null
          address_line_2: string | null
          avatar_url: string | null
          billing_address: string | null
          billing_city: string | null
          billing_country: string | null
          billing_postal_code: string | null
          city: string | null
          company_name: string | null
          country: string | null
          created_at: string
          deleted_at: string | null
          first_name: string | null
          id: string
          last_name: string | null
          last_login_at: string | null
          locale: string
          onboarding_completed: boolean
          phone: string | null
          postal_code: string | null
          tax_id: string | null
          theme_preference: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_status?: 'active' | 'inactive' | 'suspended' | 'invited' | null
          address?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          avatar_url?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_country?: string | null
          billing_postal_code?: string | null
          city?: string | null
          company_name?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          last_login_at?: string | null
          locale?: string
          onboarding_completed?: boolean
          phone?: string | null
          postal_code?: string | null
          tax_id?: string | null
          theme_preference?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_status?: 'active' | 'inactive' | 'suspended' | 'invited' | null
          address?: string | null
          address_line_1?: string | null
          address_line_2?: string | null
          avatar_url?: string | null
          billing_address?: string | null
          billing_city?: string | null
          billing_country?: string | null
          billing_postal_code?: string | null
          city?: string | null
          company_name?: string | null
          country?: string | null
          created_at?: string
          deleted_at?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          last_login_at?: string | null
          locale?: string
          onboarding_completed?: boolean
          phone?: string | null
          postal_code?: string | null
          tax_id?: string | null
          theme_preference?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      registration_settings: {
        Row: {
          allow_admin_creation: boolean
          allow_email_invitation: boolean
          allow_self_signup: boolean
          created_at: string
          default_role: Database["public"]["Enums"]["app_role"]
          id: string
          require_email_verification: boolean
          updated_at: string
        }
        Insert: {
          allow_admin_creation?: boolean
          allow_email_invitation?: boolean
          allow_self_signup?: boolean
          created_at?: string
          default_role?: Database["public"]["Enums"]["app_role"]
          id?: string
          require_email_verification?: boolean
          updated_at?: string
        }
        Update: {
          allow_admin_creation?: boolean
          allow_email_invitation?: boolean
          allow_self_signup?: boolean
          created_at?: string
          default_role?: Database["public"]["Enums"]["app_role"]
          id?: string
          require_email_verification?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      restore_jobs: {
        Row: {
          backup_id: string
          finished_at: string | null
          id: string
          mode: string
          preflight_result_json: Json | null
          requested_at: string
          requested_by: string
          result_json: Json | null
          started_at: string | null
          status: string
          target_profile_id: string | null
        }
        Insert: {
          backup_id: string
          finished_at?: string | null
          id?: string
          mode?: string
          preflight_result_json?: Json | null
          requested_at?: string
          requested_by: string
          result_json?: Json | null
          started_at?: string | null
          status: string
          target_profile_id?: string | null
        }
        Update: {
          backup_id?: string
          finished_at?: string | null
          id?: string
          mode?: string
          preflight_result_json?: Json | null
          requested_at?: string
          requested_by?: string
          result_json?: Json | null
          started_at?: string | null
          status?: string
          target_profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restore_jobs_backup_id_fkey"
            columns: ["backup_id"]
            isOneToOne: false
            referencedRelation: "backup_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          id: string
          permission_id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          id?: string
          permission_id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          id?: string
          permission_id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
        ]
      }
      setting_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_value: Json | null
          old_value: Json | null
          setting_domain: string
          setting_key: string
          source: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          setting_domain?: string
          setting_key: string
          source?: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          setting_domain?: string
          setting_key?: string
          source?: string
        }
        Relationships: []
      }
      smtp_settings: {
        Row: {
          created_at: string
          encryption_type: string | null
          host: string | null
          id: string
          is_active: boolean
          port: number | null
          sender_email: string | null
          sender_name: string | null
          updated_at: string
          username: string | null
        }
        Insert: {
          created_at?: string
          encryption_type?: string | null
          host?: string | null
          id?: string
          is_active?: boolean
          port?: number | null
          sender_email?: string | null
          sender_name?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          encryption_type?: string | null
          host?: string | null
          id?: string
          is_active?: boolean
          port?: number | null
          sender_email?: string | null
          sender_name?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      system_modules: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          created_at: string
          description: string | null
          id: string
          is_core: boolean
          is_enabled: boolean
          key: string
          name: string
          nav_section: string
          route_path: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_core?: boolean
          is_enabled?: boolean
          key: string
          name: string
          nav_section: string
          route_path?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_core?: boolean
          is_enabled?: boolean
          key?: string
          name?: string
          nav_section?: string
          route_path?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_groups: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          group_id: string
          id: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          group_id: string
          id?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          group_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          code: string
          description: string | null
          is_active: boolean
          name: string
          payload_schema_json: Json | null
        }
        Insert: {
          code: string
          description?: string | null
          is_active?: boolean
          name: string
          payload_schema_json?: Json | null
        }
        Update: {
          code?: string
          description?: string | null
          is_active?: boolean
          name?: string
          payload_schema_json?: Json | null
        }
        Relationships: []
      }
      webhook_logs: {
        Row: {
          attempt_number: number
          created_at: string
          event: string
          id: string
          is_success: boolean | null
          payload: Json | null
          response_body: string | null
          response_status: number | null
          success: boolean
          webhook_id: string
        }
        Insert: {
          attempt_number: number
          created_at?: string
          event: string
          id?: string
          is_success?: boolean | null
          payload?: Json | null
          response_body?: string | null
          response_status?: number | null
          success?: boolean
          webhook_id: string
        }
        Update: {
          attempt_number?: number
          created_at?: string
          event?: string
          id?: string
          is_success?: boolean | null
          payload?: Json | null
          response_body?: string | null
          response_status?: number | null
          success?: boolean
          webhook_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_logs_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "webhooks"
            referencedColumns: ["id"]
          },
        ]
      }
      webhooks: {
        Row: {
          created_at: string
          created_by: string | null
          events: Json
          id: string
          is_active: boolean
          name: string
          retry_count: number
          secret_ref: string | null
          timeout_seconds: number
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          events?: Json
          id?: string
          is_active?: boolean
          name: string
          retry_count?: number
          secret_ref?: string | null
          timeout_seconds?: number
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          events?: Json
          id?: string
          is_active?: boolean
          name?: string
          retry_count?: number
          secret_ref?: string | null
          timeout_seconds?: number
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      workspace_memberships: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_memberships_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          metadata: Json
          name: string
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          metadata?: Json
          name: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: Json
          name?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      ai_providers_safe: {
        Row: {
          azure_deployment_name: string | null
          base_url: string | null
          config: Json | null
          created_at: string | null
          created_by: string | null
          default_currency: string | null
          description: string | null
          has_secret: boolean | null
          id: string | null
          is_enabled: boolean | null
          last_connection_checked_at: string | null
          last_connection_error: string | null
          last_connection_status: string | null
          last_failure_at: string | null
          last_models_sync_at: string | null
          last_pricing_sync_at: string | null
          last_success_at: string | null
          name: string | null
          organization_id: string | null
          project_id: string | null
          provider_type: string | null
          region: string | null
          status: string | null
          updated_at: string | null
          workspace_id: string | null
        }
        Insert: {
          azure_deployment_name?: string | null
          base_url?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          default_currency?: string | null
          description?: string | null
          has_secret?: never
          id?: string | null
          is_enabled?: boolean | null
          last_connection_checked_at?: string | null
          last_connection_error?: string | null
          last_connection_status?: string | null
          last_failure_at?: string | null
          last_models_sync_at?: string | null
          last_pricing_sync_at?: string | null
          last_success_at?: string | null
          name?: string | null
          organization_id?: string | null
          project_id?: string | null
          provider_type?: string | null
          region?: string | null
          status?: string | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Update: {
          azure_deployment_name?: string | null
          base_url?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          default_currency?: string | null
          description?: string | null
          has_secret?: never
          id?: string | null
          is_enabled?: boolean | null
          last_connection_checked_at?: string | null
          last_connection_error?: string | null
          last_connection_status?: string | null
          last_failure_at?: string | null
          last_models_sync_at?: string | null
          last_pricing_sync_at?: string | null
          last_success_at?: string | null
          name?: string | null
          organization_id?: string | null
          project_id?: string | null
          provider_type?: string | null
          region?: string | null
          status?: string | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      auth_providers_safe: {
        Row: {
          display_order: number | null
          id: string | null
          is_configured: boolean | null
          is_enabled: boolean | null
          provider_name: string | null
          provider_type: string | null
        }
        Insert: {
          display_order?: number | null
          id?: string | null
          is_configured?: never
          is_enabled?: boolean | null
          provider_name?: string | null
          provider_type?: string | null
        }
        Update: {
          display_order?: number | null
          id?: string | null
          is_configured?: never
          is_enabled?: boolean | null
          provider_name?: string | null
          provider_type?: string | null
        }
        Relationships: []
      }
      smtp_settings_safe: {
        Row: {
          created_at: string | null
          encryption_type: string | null
          host: string | null
          id: string | null
          is_active: boolean | null
          port: number | null
          sender_email: string | null
          sender_name: string | null
          updated_at: string | null
          username: string | null
        }
        Insert: {
          created_at?: string | null
          encryption_type?: string | null
          host?: string | null
          id?: string | null
          is_active?: boolean | null
          port?: number | null
          sender_email?: string | null
          sender_name?: string | null
          updated_at?: string | null
          username?: string | null
        }
        Update: {
          created_at?: string | null
          encryption_type?: string | null
          host?: string | null
          id?: string | null
          is_active?: boolean | null
          port?: number | null
          sender_email?: string | null
          sender_name?: string | null
          updated_at?: string | null
          username?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      check_user_active: { Args: { _user_id: string }; Returns: boolean }
      delete_ai_provider_secret: {
        Args: { p_provider_id: string }
        Returns: undefined
      }
      get_ai_provider_api_key_for_runtime: {
        Args: { p_provider_id: string }
        Returns: string
      }
      get_public_tables: {
        Args: never
        Returns: {
          table_name: string
        }[]
      }
      get_public_analytics_config: {
        Args: never
        Returns: {
          enabled: boolean
          gtm_container_id: string | null
        }[]
      }
      get_setup_status: { Args: never; Returns: boolean }
      get_smtp_password_for_runtime: { Args: never; Returns: string }
      get_webhook_secret: { Args: { _secret_ref: string }; Returns: string }
      claim_rate_limit: {
        Args: {
          _bucket: string
          _key: string
          _max_requests: number
          _window_seconds: number
        }
        Returns: { allowed: boolean; retry_after_seconds: number }[]
      }
      has_permission: {
        Args: { _permission: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      mark_profile_last_login: { Args: never; Returns: void }
      log_audit_event: {
        Args: {
          _action: string
          _details?: Json
          _entity_id?: string
          _entity_type?: string
          _ip_address?: string
        }
        Returns: string
      }
      update_smtp_settings: {
        Args: {
          _encryption_type: string
          _host: string
          _id: string
          _is_active: boolean
          _password: string
          _port: number
          _sender_email: string
          _sender_name: string
          _username: string
        }
        Returns: undefined
      }
      upsert_ai_provider_secret: {
        Args: { p_provider_id: string; p_secret: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "super_admin" | "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "user"],
    },
  },
} as const
