import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const dbPath = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.resolve(process.cwd(), 'suchak.db');

export const db = new DatabaseSync(dbPath);

export function initSchema(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS crops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      kannada_name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'Quintal',
      image_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      region TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS markets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      apmc_code TEXT NOT NULL UNIQUE,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      mandi_fee_pct REAL NOT NULL DEFAULT 1.5,
      handling_cost_per_qtl REAL NOT NULL DEFAULT 42.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS market_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
      price_date TEXT NOT NULL,
      min_price REAL NOT NULL,
      max_price REAL NOT NULL,
      modal_price REAL NOT NULL,
      arrivals_qtl REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'INR/Quintal',
      source_type TEXT NOT NULL DEFAULT 'reference_benchmark',
      source_label TEXT NOT NULL DEFAULT 'Karnataka APMC Reference Benchmark',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(crop_id, market_id, price_date)
    );

    CREATE INDEX IF NOT EXISTS idx_market_prices_crop_market_date
      ON market_prices(crop_id, market_id, price_date);

    CREATE INDEX IF NOT EXISTS idx_market_prices_date
      ON market_prices(price_date);

    CREATE TABLE IF NOT EXISTS model_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
      model_name TEXT NOT NULL,
      train_size INTEGER NOT NULL,
      test_size INTEGER NOT NULL,
      mae REAL NOT NULL,
      rmse REAL NOT NULL,
      mape REAL NOT NULL,
      evaluated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS simulation_scenarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
      arrival_delta_pct REAL NOT NULL,
      demand_delta_pct REAL NOT NULL,
      period_days INTEGER NOT NULL,
      quantity_qtl REAL NOT NULL DEFAULT 10,
      baseline_price REAL NOT NULL,
      simulated_price REAL NOT NULL,
      price_change_pct REAL NOT NULL,
      net_return_total REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ingestion_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_name TEXT NOT NULL,
      records_processed INTEGER NOT NULL,
      records_inserted INTEGER NOT NULL,
      status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      identifier TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      organization TEXT NOT NULL,
      preferred_lang TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_trust_profiles (
      identifier TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      organization TEXT NOT NULL,
      apmc_kyc_score INTEGER NOT NULL DEFAULT 90,
      reporting_score INTEGER NOT NULL DEFAULT 88,
      reliability_score INTEGER NOT NULL DEFAULT 91,
      community_score INTEGER NOT NULL DEFAULT 86,
      endorsements_count INTEGER NOT NULL DEFAULT 14,
      verified_batches INTEGER NOT NULL DEFAULT 28,
      on_time_rate_pct REAL NOT NULL DEFAULT 96.4,
      public_handle TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
