export interface DrawGame {
  id: string;
  key: string;
  name: string;
  main_numbers_count: number;
  main_numbers_count_min?: number | null;
  main_numbers_min: number;
  main_numbers_max: number;
  special_numbers_count: number;
  special_numbers_min: number | null;
  special_numbers_max: number | null;
  timezone: string;
  is_active: boolean;
  rules_summary: string | null;
  ui_order: number;
  created_at: string;
  updated_at: string;
}

export interface DrawGameSchedule {
  id: string;
  game_id: string;
  day_of_week: number;
  draw_time: string;
  end_time: string | null;
  interval_minutes: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DrawGameInfo {
  game_id: string;
  external_game_type: string;
  coupon_price_text: string | null;
  draws_label: string | null;
  next_draw_at: string | null;
  closest_prize_value: number | null;
  closest_prize_pool_type: string | null;
  play_site_path: string | null;
  raw_payload: Record<string, unknown>;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DrawJackpotSnapshot {
  id: string;
  game_id: string;
  snapshot_at: string;
  next_draw_at: string | null;
  jackpot_value: number | null;
  jackpot_plus_value: number | null;
  source_ref: string | null;
  raw_payload: Record<string, unknown>;
  created_at: string;
}

export interface DrawHighestWin {
  id: string;
  game_id: string | null;
  external_game_type: string;
  win_date_utc: string | null;
  amount_fixed: number | null;
  bonus: number | null;
  place: string | null;
  address: string | null;
  rank: string | null;
  source_ref: string;
  raw_payload: Record<string, unknown>;
  created_at: string;
}

export interface DrawResult {
  id: string;
  game_id: string;
  draw_system_id: number;
  draw_date: string;
  main_numbers: number[];
  special_numbers: number[];
  // Projekcje list wyników nie pobierają metadanych synchronizacji.
  source_type?: string;
  source_ref?: string | null;
  dedupe_key?: string;
  raw_payload?: Record<string, unknown>;
  synced_at?: string | null;
  created_at?: string;
  updated_at?: string;
  draw_result_reviews?: { reason: "identity" | "historical" | "tiers" } | null;
  draw_result_tiers?: DrawResultTier[];
  draw_games?: { name: string } | null;
}

export interface DrawResultTier {
  id: string;
  draw_result_id?: string;
  tier_code: string;
  tier_label: string;
  winners_count: number | null;
  prize_amount: number | null;
  currency: string;
  created_at?: string;
  updated_at?: string;
}

export interface DrawStatsSnapshot {
  draw_review_count?: number;
  id: string;
  game_id: string;
  snapshot_type: string;
  date_from: string | null;
  date_to: string | null;
  total_draws: number;
  frequency_main: NumberFrequency[];
  frequency_special: NumberFrequency[];
  hot_numbers: NumberFrequency[];
  cold_numbers: NumberFrequency[];
  summary_json: Record<string, unknown>;
  computed_at: string;
  created_at: string;
}

export interface NumberFrequency {
  number: number;
  count: number;
}

export interface GeneratedSet {
  notify_from?: string | null;
  notify_min_hits?: number | null;
  id: string;
  game_id: string;
  user_id: string;
  generation_mode: string;
  main_numbers: number[];
  special_numbers: number[];
  filters_json: Record<string, unknown>;
  ai_used: boolean;
  disclaimer_shown: boolean;
  comparison_group_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserDrawJournalEntry {
  id: string;
  user_id: string;
  game_id: string;
  title: string;
  main_numbers: number[];
  special_numbers: number[];
  play_date: string | null;
  cost: number | null;
  win_amount: number | null;
  status: JournalEntryStatus;
  tags: string[];
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type JournalEntryStatus = "draft" | "played" | "checked";

export interface UserDrawFavorite {
  id: string;
  user_id: string;
  game_id: string;
  label: string | null;
  main_numbers: number[];
  special_numbers: number[];
  created_at: string;
  updated_at: string;
}

export interface UserDrawTransaction {
  id: string;
  journal_entry_id: string | null;
  user_id: string;
  amount: number;
  type: string;
  category: "deposit" | "withdrawal" | "play_cost" | "play_winning";
  title: string | null;
  description: string | null;
  created_at: string;
}

export type WalletSummary = {
  totalDeposits: number;
  totalWithdrawals: number;
  totalCosts: number;
  totalWinnings: number;
  balance: number;
  roi: number | null;
  playedCount: number;
  wonCount: number;
};

export interface DrawImport {
  id: string;
  user_id: string;
  game_id: string | null;
  import_type: string;
  file_name: string;
  storage_path: string | null;
  status: ImportStatus;
  mapping_json?: Record<string, unknown>;
  summary_json?: Record<string, unknown>;
  error_count: number;
  processed_count: number;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export type ImportStatus = "uploaded" | "processing" | "completed" | "failed";

export interface DrawSyncJob {
  id: string;
  game_id: string | null;
  job_type: string;
  trigger_type: string;
  status: SyncJobStatus;
  date_from: string | null;
  date_to: string | null;
  attempts_count: number;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  logs_json?: unknown[];
  records_created: number;
  records_updated: number;
  records_skipped: number;
  created_at: string;
}

export type SyncJobStatus = "queued" | "running" | "completed" | "failed";

export interface DrawUserSubscription {
  id: string;
  user_id: string;
  game_id: string;
  notify_new_results: boolean;
  notify_jackpots: boolean;
  created_at: string;
  updated_at: string;
}

export interface DrawCatalogItem {
  id: string;
  catalog_type: "scratch" | "little_game" | "instant_ticket";
  external_id: number | null;
  name: string;
  description: string | null;
  price: number | null;
  status: string | null;
  highest_win: number | null;
  image_url: string | null;
  date_release: string | null;
  date_sales_end: string | null;
  raw_payload: Record<string, unknown>;
  source_ref: string | null;
  created_at: string;
  updated_at: string;
}

export interface DrawLocation {
  id: string;
  location_type: "point" | "department";
  name: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  phone: string | null;
  email: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  opening_hours: unknown[];
  source_ref: string | null;
  raw_payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DrawAiExplanation {
  id: string;
  user_id: string;
  game_id: string;
  draw_result_id: string | null;
  generated_set_id: string | null;
  provider: string | null;
  model: string | null;
  prompt: string | null;
  explanation: string | null;
  disclaimer_shown: boolean;
  consent_given: boolean;
  created_at: string;
}

export interface DrawAiExplanationWithRelations extends DrawAiExplanation {
  draw_games?: { name: string } | null;
  draw_results?: {
    id: string;
    draw_date: string;
    draw_system_id: number;
    updated_at?: string;
    draw_result_reviews?: { reason: string } | null;
    main_numbers: number[];
    special_numbers: number[];
  } | null;
  generated_sets?: {
    id: string;
    generation_mode: string;
    main_numbers: number[];
    special_numbers: number[];
  } | null;
}
