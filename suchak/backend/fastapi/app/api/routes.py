import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.ml.pipeline import train_and_evaluate
from app.models.entities import Crop, District, Market, MarketPrice
from app.schemas.market import ChatRequest, SimulationRequest
from app.services.intelligence import compute_net_return_ranking, query_gemini_grounded

router = APIRouter(prefix="/api")


@router.get("/health")
def health(db: Session = Depends(get_db)):
    return {
        "status": "ok",
        "crops": db.query(Crop).count(),
        "markets": db.query(Market).count(),
        "price_records": db.query(MarketPrice).count(),
    }


@router.get("/crops")
def list_crops(db: Session = Depends(get_db)):
    return {
        "crops": db.query(Crop).all(),
        "districts": db.query(District).all(),
        "markets": db.query(Market).all(),
    }


@router.get("/forecasts")
def get_forecast(
    crop: str = Query("tomato"),
    marketId: int | None = Query(None),
    horizon: int = Query(14, ge=7, le=60),
    db: Session = Depends(get_db),
):
    crop_row = db.query(Crop).filter(Crop.slug == crop).first()
    if not crop_row:
        raise HTTPException(status_code=404, detail="Crop not found")

    q = db.query(MarketPrice).filter(MarketPrice.crop_id == crop_row.id)
    if marketId:
        q = q.filter(MarketPrice.market_id == marketId)
    rows = q.order_by(MarketPrice.price_date.asc()).all()
    if not rows:
        return {"cropSlug": crop, "isExperimental": True, "points": [], "modelComparison": []}

    market_obj = db.query(Market).filter(Market.id == rows[0].market_id).first()
    df = pd.DataFrame([
        {"price_date": r.price_date, "modal_price": r.modal_price, "arrivals_qtl": r.arrivals_qtl}
        for r in rows if r.market_id == rows[0].market_id
    ])
    return train_and_evaluate(df, crop_row.slug, market_obj.apmc_code if market_obj else "KA", horizon)


@router.get("/recommendations")
def get_recommendations(
    crop: str = Query("tomato"),
    originDistrictId: int = Query(1),
    qty: float = Query(15.0, ge=1.0),
    transportRate: float = Query(3.5, ge=0.5),
    otherCost: float = Query(35.0, ge=0.0),
    db: Session = Depends(get_db),
):
    return compute_net_return_ranking(db, crop, originDistrictId, qty, transportRate, otherCost)


@router.post("/simulate")
def simulate_scenario(payload: SimulationRequest, db: Session = Depends(get_db)):
    crop_row = db.query(Crop).filter(Crop.slug == payload.crop).first()
    if not crop_row:
        raise HTTPException(status_code=404, detail="Crop not found")
    latest = (
        db.query(MarketPrice)
        .filter(MarketPrice.crop_id == crop_row.id, MarketPrice.market_id == payload.marketId)
        .order_by(MarketPrice.price_date.desc())
        .first()
    )
    if not latest:
        raise HTTPException(status_code=404, detail="No baseline data for crop/market")

    elasticity_supply = -0.52 if payload.crop in ("tomato", "onion", "potato") else -0.30
    elasticity_demand = 0.44 if payload.crop in ("tomato", "onion", "potato") else 0.34
    pct_shift = round(elasticity_supply * payload.arrivalDeltaPct + elasticity_demand * payload.demandDeltaPct, 1)
    sim_price = round(latest.modal_price * (1 + pct_shift / 100.0))
    return {
        "isSimulated": True,
        "cropSlug": payload.crop,
        "baselinePrice": latest.modal_price,
        "simulatedPrice": sim_price,
        "priceChangePct": pct_shift,
    }


@router.post("/chat")
def chat_endpoint(payload: ChatRequest, db: Session = Depends(get_db)):
    latest = db.query(MarketPrice).order_by(MarketPrice.price_date.desc()).limit(15).all()
    snapshot = str([{"crop_id": r.crop_id, "market_id": r.market_id, "modal": r.modal_price, "date": str(r.price_date)} for r in latest])
    reply = query_gemini_grounded(payload.message, snapshot, payload.language)
    return {"reply": reply, "model": "gemini-4-hydrogen"}
