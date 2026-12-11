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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          agent_id: string | null
          agent_name: string | null
          created_at: string
          detail: string | null
          id: string
          ok: boolean
          owner_id: string
          resource: string | null
          tool: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          ok?: boolean
          owner_id: string
          resource?: string | null
          tool: string
        }
        Update: {
          agent_id?: string | null
          agent_name?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          ok?: boolean
          owner_id?: string
          resource?: string | null
          tool?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_remote_grants: {
        Row: {
          agent_id: string
          allow_files: boolean
          allow_instructions: boolean
          allowed_methods: string[] | null
          allowed_tools: string[] | null
          created_at: string
          owner_id: string
          server_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          allow_files?: boolean
          allow_instructions?: boolean
          allowed_methods?: string[] | null
          allowed_tools?: string[] | null
          created_at?: string
          owner_id: string
          server_id: string
        }
        Update: {
          agent_id?: string
          allow_files?: boolean
          allow_instructions?: boolean
          allowed_methods?: string[] | null
          allowed_tools?: string[] | null
          created_at?: string
          owner_id?: string
          server_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_remote_grants_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_remote_grants_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "remote_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          allow_meta_model: boolean
          avatar_key: string | null
          client_id: string
          created_at: string
          file_access: string
          id: string
          last_seen_at: string | null
          meta_model_daily_cap: number
          name: string
          owner_id: string
          revoked: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          allow_meta_model?: boolean
          avatar_key?: string | null
          client_id: string
          created_at?: string
          file_access?: string
          id?: string
          last_seen_at?: string | null
          meta_model_daily_cap?: number
          name: string
          owner_id: string
          revoked?: boolean
          user_id?: string | null
        }
        Update: {
          allow_meta_model?: boolean
          avatar_key?: string | null
          client_id?: string
          created_at?: string
          file_access?: string
          id?: string
          last_seen_at?: string | null
          meta_model_daily_cap?: number
          name?: string
          owner_id?: string
          revoked?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      app_owner: {
        Row: {
          created_at: string
          id: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          id?: boolean
          user_id?: string
        }
        Relationships: []
      }
      conversation_entries: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          owner_id: string
          server_id: string
          source: string
          speaker: string
          spoken_at: string
          text: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          owner_id: string
          server_id: string
          source?: string
          speaker?: string
          spoken_at?: string
          text: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          server_id?: string
          source?: string
          speaker?: string
          spoken_at?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_entries_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "remote_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      file_agent_shares: {
        Row: {
          agent_id: string
          created_at: string
          file_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          file_id: string
          owner_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          file_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "file_agent_shares_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "file_agent_shares_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          agent_id: string | null
          agent_visible: boolean
          created_at: string
          folder: string
          id: string
          mime_type: string
          name: string
          owner_id: string
          size_bytes: number
          source: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_visible?: boolean
          created_at?: string
          folder?: string
          id?: string
          mime_type?: string
          name: string
          owner_id: string
          size_bytes?: number
          source?: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          agent_visible?: boolean
          created_at?: string
          folder?: string
          id?: string
          mime_type?: string
          name?: string
          owner_id?: string
          size_bytes?: number
          source?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "files_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      game_chat_messages: {
        Row: {
          body: string
          created_at: string
          from_id: string
          hidden: boolean
          id: string
          owner_id: string
          to_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_id: string
          hidden?: boolean
          id?: string
          owner_id: string
          to_id: string
        }
        Update: {
          body?: string
          created_at?: string
          from_id?: string
          hidden?: boolean
          id?: string
          owner_id?: string
          to_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_chat_messages_from_id_fkey"
            columns: ["from_id"]
            isOneToOne: false
            referencedRelation: "game_visitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_chat_messages_to_id_fkey"
            columns: ["to_id"]
            isOneToOne: false
            referencedRelation: "game_visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      game_friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          owner_id: string
          requester_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          owner_id: string
          requester_id: string
          status?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          owner_id?: string
          requester_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "game_visitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "game_visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      game_interactions: {
        Row: {
          created_at: string
          delivered_at: string | null
          guest: string | null
          id: number
          owner_id: string
          replied_at: string | null
          reply: string | null
          said: string
          scene: string | null
          status: string
          who: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          guest?: string | null
          id?: never
          owner_id: string
          replied_at?: string | null
          reply?: string | null
          said: string
          scene?: string | null
          status?: string
          who: string
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          guest?: string | null
          id?: never
          owner_id?: string
          replied_at?: string | null
          reply?: string | null
          said?: string
          scene?: string | null
          status?: string
          who?: string
        }
        Relationships: []
      }
      game_moments: {
        Row: {
          created_at: string
          event: string
          guest: string | null
          id: string
          is_check: boolean
          note: string | null
          owner_id: string
          scene: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          guest?: string | null
          id?: string
          is_check?: boolean
          note?: string | null
          owner_id: string
          scene?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          guest?: string | null
          id?: string
          is_check?: boolean
          note?: string | null
          owner_id?: string
          scene?: string | null
        }
        Relationships: []
      }
      game_posts: {
        Row: {
          answer: string | null
          author: string | null
          body: string
          created_at: string
          hidden: boolean
          id: string
          kind: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          author?: string | null
          body: string
          created_at?: string
          hidden?: boolean
          id?: string
          kind: string
          owner_id: string
        }
        Update: {
          answer?: string | null
          author?: string | null
          body?: string
          created_at?: string
          hidden?: boolean
          id?: string
          kind?: string
          owner_id?: string
        }
        Relationships: []
      }
      game_settings: {
        Row: {
          code_hash: string
          code_hint: string
          created_at: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          code_hint: string
          created_at?: string
          owner_id: string
        }
        Update: {
          code_hash?: string
          code_hint?: string
          created_at?: string
          owner_id?: string
        }
        Relationships: []
      }
      game_visitors: {
        Row: {
          blocked: boolean
          created_at: string
          id: string
          last_scene: string | null
          last_seen_at: string | null
          name: string
          name_key: string
          owner_id: string
          pass_hash: string | null
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          created_at?: string
          id?: string
          last_scene?: string | null
          last_seen_at?: string | null
          name: string
          name_key: string
          owner_id: string
          pass_hash?: string | null
        }
        Update: {
          blocked?: boolean
          created_at?: string
          id?: string
          last_scene?: string | null
          last_seen_at?: string | null
          name?: string
          name_key?: string
          owner_id?: string
          pass_hash?: string | null
        }
        Relationships: []
      }
      hub_api_keys: {
        Row: {
          agent_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          key_hash: string
          last_used_at: string | null
          name: string
          owner_id: string
          prefix: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          key_hash: string
          last_used_at?: string | null
          name: string
          owner_id: string
          prefix: string
          revoked_at?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          key_hash?: string
          last_used_at?: string | null
          name?: string
          owner_id?: string
          prefix?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hub_api_keys_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_auth_failures: {
        Row: {
          account: string | null
          client_id: string | null
          created_at: string
          detail: string | null
          id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          account?: string | null
          client_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          reason: string
        }
        Update: {
          account?: string | null
          client_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          reason?: string
        }
        Relationships: []
      }
      remote_instructions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          id: string
          owner_id: string
          read_at: string | null
          read_by_agent_id: string | null
          server_id: string | null
          source: string
          text: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          owner_id: string
          read_at?: string | null
          read_by_agent_id?: string | null
          server_id?: string | null
          source?: string
          text: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          read_at?: string | null
          read_by_agent_id?: string | null
          server_id?: string | null
          source?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "remote_instructions_read_by_agent_id_fkey"
            columns: ["read_by_agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remote_instructions_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "remote_servers"
            referencedColumns: ["id"]
          },
        ]
      }
      remote_servers: {
        Row: {
          auth_type: string
          cached_tools: NonNullable<Json>
          ciphertext: string | null
          created_at: string
          enabled: boolean
          header_name: string | null
          id: string
          inbox_enabled: boolean
          inbox_secret_hash: string | null
          kind: string
          last_checked_at: string | null
          last_error: string | null
          last_status: string | null
          name: string
          oauth_account: string | null
          oauth_ciphertext: string | null
          oauth_connected_at: string | null
          oauth_meta: Json | null
          oauth_pending: string | null
          oauth_state_hash: string | null
          owner_id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          auth_type?: string
          cached_tools?: NonNullable<Json>
          ciphertext?: string | null
          created_at?: string
          enabled?: boolean
          header_name?: string | null
          id?: string
          inbox_enabled?: boolean
          inbox_secret_hash?: string | null
          kind?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_status?: string | null
          name: string
          oauth_account?: string | null
          oauth_ciphertext?: string | null
          oauth_connected_at?: string | null
          oauth_meta?: Json | null
          oauth_pending?: string | null
          oauth_state_hash?: string | null
          owner_id: string
          url: string
        }
        Update: {
          auth_type?: string
          cached_tools?: NonNullable<Json>
          ciphertext?: string | null
          created_at?: string
          enabled?: boolean
          header_name?: string | null
          id?: string
          inbox_enabled?: boolean
          inbox_secret_hash?: string | null
          kind?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_status?: string | null
          name?: string
          oauth_account?: string | null
          oauth_ciphertext?: string | null
          oauth_connected_at?: string | null
          oauth_meta?: Json | null
          oauth_pending?: string | null
          oauth_state_hash?: string | null
          owner_id?: string
          url?: string
        }
        Relationships: []
      }
      secret_grants: {
        Row: {
          agent_id: string
          created_at: string
          owner_id: string
          secret_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          owner_id: string
          secret_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          owner_id?: string
          secret_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "secret_grants_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "secret_grants_secret_id_fkey"
            columns: ["secret_id"]
            isOneToOne: false
            referencedRelation: "secrets"
            referencedColumns: ["id"]
          },
        ]
      }
      secrets: {
        Row: {
          ciphertext: string
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          ciphertext?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      agent_owner_id: { Args: Record<PropertyKey, never>; Returns: string }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      is_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      my_agent_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_agent_server_ids: {
        Args: { _instructions?: boolean }
        Returns: string[]
      }
      my_auth_failures: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
          created_at: string
          id: string
          reason: string
        }[]
      }
      my_file_access: { Args: Record<PropertyKey, never>; Returns: string }
      my_secret_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      owner_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      touch_my_agent: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
