from __future__ import annotations

import math
from google import genai
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import Crop, District, Market, MarketPrice


def haversine_road_km(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2) ** 2
    )
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)) * 1.28)


def compute_net_return_ranking(
    db: Session,
    crop_slug: str,
    origin_district_id: int,
    quantity_qtl: float = 15.0,
    transport_rate: float = 3.5,
    other_cost_per_qtl: float = 35.0,
) -> dict:
    crop = db.query(Crop).filter(Crop.slug == crop_slug).first()
    origin = db.query(District).filter(District.id == origin_district_id).first()
    if not crop or not origin:
        return {"recommendations": [], "reason": "Crop or district not found."}

    markets = db.query(Market).all()
    items = []
    for m in markets:
        latest = (
            db.query(MarketPrice)
            .filter(MarketPrice.crop_id == crop.id, MarketPrice.market_id == m.id)
            .order_by(MarketPrice.price_date.desc())
            .first()
        )
        if not latest:
            continue
        dist_km = max(12, haversine_road_km(origin.lat, origin.lng, m.lat, m.lng))
        gross = latest.modal_price * quantity_qtl
        transport = dist_km * transport_rate * quantity_qtl
        mandi_fee = gross * (m.mandi_fee_pct / 100.0)
        handling = m.handling_cost_per_qtl * quantity_qtl
        other_total = other_cost_per_qtl * quantity_qtl + mandi_fee + handling
        net_return = gross - transport - other_total

        items.append({
            "marketId": m.id,
            "marketName": m.name,
            "districtName": m.district.name,
            "distanceKm": dist_km,
            "modalPrice": latest.modal_price,
            "grossRevenue": round(gross),
            "transportCost": round(transport),
            "otherCosts": round(other_total),
            "expectedNetReturn": round(net_return),
            "latestDate": str(latest.price_date),
        })

    items.sort(key=lambda x: x["expectedNetReturn"], reverse=True)
    return {"cropName": crop.name, "originDistrictName": origin.name, "recommendations": items}


def query_gemini_grounded(message: str, context_json: str, language: str = "en") -> str:
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is missing from backend environment.")
    client = genai.Client(api_key=settings.gemini_api_key)
    sys_prompt = (
        f"You are SUCHAK AI for Karnataka APMC markets. Language: {language}. "
        "Answer strictly from the provided verified data snapshot without inventing prices.\n"
        f"CONTEXT:\n{context_json}"
    )
    resp = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=f"{sys_prompt}\n\nUSER: {message}",
    )
    return resp.text or ""
