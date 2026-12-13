"""
Agmarknet & data.gov.in Open Government Data ingestion pipeline for Karnataka APMCs.

Requires a valid DATA_GOV_API_KEY in `.env` for live Agmarknet API pulls
(Resource ID: 9ef84268-d588-465a-a308-a864a43d0070 — Current Daily Price of Various Commodities).
Alternatively supports local Agmarknet CSV exports via `ingest_csv_dataframe()`.
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any
import httpx
import pandas as pd
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import Crop, District, Market, MarketPrice

logger = logging.getLogger(__name__)

CROP_ALIASES = {
    "tomato": "tomato",
    "onion": "onion",
    "potato": "potato",
    "maize": "maize",
    "paddy(dhan)(common)": "paddy",
    "paddy": "paddy",
    "dry chillies": "chilli",
    "chilli red": "chilli",
    "ragi (finger millet)": "ragi",
    "arecanut(betelnut/supari)": "arecanut",
}

MARKET_ALIASES = {
    "kolar": "KA-KLR-01",
    "bangalore": "KA-BLR-01",
    "bengaluru": "KA-BLR-01",
    "chintamani": "KA-CBP-01",
    "chickballapur": "KA-CBP-01",
    "mysore": "KA-MYS-01",
    "mysuru": "KA-MYS-01",
    "hassan": "KA-HSN-01",
    "tumkur": "KA-TMK-01",
    "tumakuru": "KA-TMK-01",
    "mandya": "KA-MDY-01",
    "davangere": "KA-DVG-01",
    "davanagere": "KA-DVG-01",
    "byadgi": "KA-BYD-01",
    "hubli (amaragol)": "KA-HBL-01",
    "hubballi": "KA-HBL-01",
    "gadag": "KA-GDG-01",
    "chitradurga": "KA-CTA-01",
    "raichur": "KA-RCR-01",
    "gangavathi": "KA-GVT-01",
    "bellary": "KA-BLY-01",
    "ballari": "KA-BLY-01",
}


def standardize_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]
    if "arrival_date" in df.columns and "price_date" not in df.columns:
        df["price_date"] = pd.to_datetime(df["arrival_date"], dayfirst=True, errors="coerce").dt.date
    else:
        df["price_date"] = pd.to_datetime(df.get("price_date"), errors="coerce").dt.date

    df["crop_slug"] = df.get("commodity", pd.Series(dtype=str)).astype(str).str.strip().str.lower().map(CROP_ALIASES)
    df["apmc_code"] = df.get("market", pd.Series(dtype=str)).astype(str).str.strip().str.lower().map(MARKET_ALIASES)

    for col in ("min_price", "max_price", "modal_price"):
        df[col] = pd.to_numeric(df.get(col), errors="coerce")
    df["arrivals_qtl"] = pd.to_numeric(df.get("arrivals_qtl", 0), errors="coerce").fillna(0.0)

    df = df.dropna(subset=["crop_slug", "apmc_code", "price_date", "modal_price"])
    df = df[df["modal_price"] > 0]
    df["min_price"] = df["min_price"].fillna(df["modal_price"])
    df["max_price"] = df["max_price"].fillna(df["modal_price"])
    df = df.drop_duplicates(subset=["crop_slug", "apmc_code", "price_date"], keep="last")
    return df


def fetch_datagov_karnataka(limit: int = 500) -> list[dict[str, Any]]:
    if not settings.data_gov_api_key:
        raise RuntimeError(
            "DATA_GOV_API_KEY is not configured. Register on data.gov.in and set DATA_GOV_API_KEY in backend/.env."
        )
    url = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
    params = {
        "api-key": settings.data_gov_api_key,
        "format": "json",
        "limit": limit,
        "filters[state]": "Karnataka",
    }
    with httpx.Client(timeout=20.0) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    return payload.get("records", [])


def upsert_standardized_records(db: Session, df: pd.DataFrame, source_type: str, source_label: str) -> int:
    crops = {c.slug: c.id for c in db.query(Crop).all()}
    markets = {m.apmc_code: m.id for m in db.query(Market).all()}
    inserted = 0

    for _, row in df.iterrows():
        crop_id = crops.get(row["crop_slug"])
        market_id = markets.get(row["apmc_code"])
        if not crop_id or not market_id:
            continue

        existing = (
            db.query(MarketPrice)
            .filter_by(crop_id=crop_id, market_id=market_id, price_date=row["price_date"])
            .first()
        )
        if existing:
            existing.min_price = float(row["min_price"])
            existing.max_price = float(row["max_price"])
            existing.modal_price = float(row["modal_price"])
            existing.arrivals_qtl = float(row["arrivals_qtl"])
            existing.source_type = source_type
            existing.source_label = source_label
        else:
            db.add(
                MarketPrice(
                    crop_id=crop_id,
                    market_id=market_id,
                    price_date=row["price_date"],
                    min_price=float(row["min_price"]),
                    max_price=float(row["max_price"]),
                    modal_price=float(row["modal_price"]),
                    arrivals_qtl=float(row["arrivals_qtl"]),
                    source_type=source_type,
                    source_label=source_label,
                )
            )
            inserted += 1

    db.commit()
    return inserted
