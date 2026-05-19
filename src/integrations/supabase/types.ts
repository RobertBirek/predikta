export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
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
      email_templates: {
        Row: {
          code: string
          created_at: string
          html_body: string
          id: string
          is_active: boolean
          name: string
          plain_text_body: string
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
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      groups: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          message: string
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
          account_status: string | null
          address: string | null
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
          onboarding_completed: boolean
          phone: string | null
          postal_code: string | null
          tax_id: string | null
          theme_preference: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_status?: string | null
          address?: string | null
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
          onboarding_completed?: boolean
          phone?: string | null
          postal_code?: string | null
          tax_id?: string | null
          theme_preference?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_status?: string | null
          address?: string | null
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
      user_groups: {
        Row: {
          created_at: string
          group_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          user_id: string
        }
        Update: {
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
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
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
          created_at: string
          description: string | null
          is_active: boolean
          name: string
          payload_schema_json: Json | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name: string
          payload_schema_json?: Json | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          is_active?: boolean
          name?: string
          payload_schema_json?: Json | null
          updated_at?: string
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
    }
    Views: {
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
          is_configured?: boolean | null
          is_enabled?: boolean | null
          provider_name?: string | null
          provider_type?: string | null
        }
        Update: {
          display_order?: number | null
          id?: string | null
          is_configured?: boolean | null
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
      get_public_tables: {
        Args: never
        Returns: {
          table_name: string
        }[]
      }
      get_setup_status: { Args: never; Returns: boolean }
      get_smtp_password_for_runtime: { Args: never; Returns: string }
      get_webhook_secret: { Args: { _secret_ref: string }; Returns: string }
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
