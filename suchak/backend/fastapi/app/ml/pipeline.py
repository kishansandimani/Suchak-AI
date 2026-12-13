"""
Genuine, leakage-free agricultural price forecasting pipeline using Pandas, NumPy,
Scikit-learn (Ridge, RandomForest), and XGBoost.
"""
from __future__ import annotations

from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error, root_mean_squared_error
from xgboost import XGBRegressor

MODEL_DIR = Path(__file__).resolve().parent / "artifacts"
MODEL_DIR.mkdir(parents=True, exist_ok=True)


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    data = df.sort_values("price_date").reset_index(drop=True).copy()
    data["lag_1"] = data["modal_price"].shift(1)
    data["lag_3"] = data["modal_price"].shift(3)
    data["lag_7"] = data["modal_price"].shift(7)
    data["roll_mean_7"] = data["modal_price"].shift(1).rolling(7, min_periods=1).mean()
    data["roll_std_7"] = data["modal_price"].shift(1).rolling(7, min_periods=1).std().fillna(0.0)
    data["arrival_lag_1"] = data["arrivals_qtl"].shift(1)
    dt = pd.to_datetime(data["price_date"])
    data["dow_sin"] = np.sin(2 * np.pi * dt.dt.dayofweek / 7.0)
    data["dow_cos"] = np.cos(2 * np.pi * dt.dt.dayofweek / 7.0)
    return data.dropna().reset_index(drop=True)


FEATURE_COLS = [
    "lag_1",
    "lag_3",
    "lag_7",
    "roll_mean_7",
    "roll_std_7",
    "arrival_lag_1",
    "dow_sin",
    "dow_cos",
]


def train_and_evaluate(df_raw: pd.DataFrame, crop_slug: str, market_code: str, horizon_days: int = 14) -> dict:
    n_raw = len(df_raw)
    is_experimental = n_raw < 35
    if n_raw < 12:
        return {
            "is_experimental": True,
            "experimental_reason": f"Only {n_raw} observations available; minimum 35 daily records required.",
            "selected_model": "Insufficient Data",
            "model_comparison": [],
            "forecast": [],
        }

    feat_df = engineer_features(df_raw)
    split_idx = max(5, int(len(feat_df) * 0.8))
    train_df = feat_df.iloc[:split_idx]
    test_df = feat_df.iloc[split_idx:]

    X_train, y_train = train_df[FEATURE_COLS], train_df["modal_price"]
    X_test, y_test = test_df[FEATURE_COLS], test_df["modal_price"]

    candidates = {
        "Ridge Autoregressive": Ridge(alpha=3.5),
        "Random Forest Regressor": RandomForestRegressor(n_estimators=120, max_depth=6, random_state=42),
        "XGBoost Regressor": XGBRegressor(n_estimators=120, max_depth=4, learning_rate=0.06, random_state=42),
    }

    comparisons = []
    fitted_models = {}
    for name, model in candidates.items():
        model.fit(X_train, y_train)
        preds = model.predict(X_test)
        mae = float(mean_absolute_error(y_test, preds))
        rmse = float(root_mean_squared_error(y_test, preds))
        mape = float(mean_absolute_percentage_error(y_test, preds) * 100.0)
        comparisons.append({
            "modelName": name,
            "trainSize": len(train_df),
            "testSize": len(test_df),
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "mape": round(mape, 2),
        })
        fitted_models[name] = model

    comparisons.sort(key=lambda x: x["rmse"])
    winner_name = comparisons[0]["modelName"]
    winner_rmse = comparisons[0]["rmse"]
    for idx, c in enumerate(comparisons):
        c["selected"] = idx == 0

    # Retrain winning model on full historical set and persist artifact
    winner_model = candidates[winner_name]
    winner_model.fit(feat_df[FEATURE_COLS], feat_df["modal_price"])
    artifact_path = MODEL_DIR / f"{crop_slug}_{market_code}.joblib"
    joblib.dump({"model": winner_model, "rmse": winner_rmse, "features": FEATURE_COLS}, artifact_path)

    # Recursive multi-step forecast
    history = df_raw.sort_values("price_date").copy()
    recent_arrival = float(history["arrivals_qtl"].tail(7).mean())
    last_date = pd.to_datetime(history["price_date"].iloc[-1])
    forecast_points = []

    for h in range(1, horizon_days + 1):
        next_dt = last_date + pd.Timedelta(days=h)
        prices = history["modal_price"].tolist()
        row = pd.DataFrame([{
            "lag_1": prices[-1],
            "lag_3": prices[-3] if len(prices) >= 3 else prices[0],
            "lag_7": prices[-7] if len(prices) >= 7 else prices[0],
            "roll_mean_7": float(np.mean(prices[-7:])),
            "roll_std_7": float(np.std(prices[-7:])),
            "arrival_lag_1": recent_arrival,
            "dow_sin": float(np.sin(2 * np.pi * next_dt.dayofweek / 7.0)),
            "dow_cos": float(np.cos(2 * np.pi * next_dt.dayofweek / 7.0)),
        }])
        pred = float(winner_model.predict(row[FEATURE_COLS])[0])
        band = 1.64 * max(winner_rmse, prices[-1] * 0.025) * np.sqrt(1 + (h - 1) * 0.14)
        forecast_points.append({
            "date": next_dt.strftime("%Y-%m-%d"),
            "predictedPrice": round(pred, 2),
            "expectedMin": round(max(100.0, pred - band), 2),
            "expectedMax": round(pred + band, 2),
        })
        history = pd.concat([
            history,
            pd.DataFrame([{"price_date": next_dt.date(), "modal_price": pred, "arrivals_qtl": recent_arrival}]),
        ], ignore_index=True)

    return {
        "is_experimental": is_experimental,
        "experimental_reason": (
            f"Only {n_raw} daily observations available; minimum 35 required." if is_experimental else None
        ),
        "selected_model": winner_name,
        "model_comparison": comparisons,
        "forecast": forecast_points,
    }
