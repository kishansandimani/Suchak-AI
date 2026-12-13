# SUCHAK — Suchak Agricultural Market Intelligence

SUCHAK is a Karnataka-focused agricultural market intelligence platform combining market monitoring, APMC crop exploration, leakage-free time-series price forecasting, supply-demand imbalance detection, net-return market recommendations, counterfactual what-if simulation, and a Gemini-powered agricultural assistant.

## Architecture Overview

1. **Frontend (`/suchak/frontend`)**: React 19 + TypeScript + Tailwind CSS v4 + Motion + custom interactive SVG charts across all pages (`LoginView`, `DashboardView`, `CropSelectionView`, `PriceForecastView`, `SupplyDemandView`, `MarketAdvisorView`, `WhatIfSimulatorView`, `DataExplorerView`, `ModelIntelligenceView`, and `SuchakChatbot`):
   - **Dashboard**: Karnataka market KPIs, 30-day multi-crop trends, 7-day price movers, priority alerts, and recent mandi trades.
   - **Crop Selection**: Searchable crop catalog, category filters, Karnataka district & APMC filters, market comparison, and honest empty states for crops without verified records (e.g., Areca Nut).
   - **Price Forecast**: Chronological 80/20 walk-forward validation comparing Ridge Autoregressive, Holt-Winters Damped Trend, and Rolling Baseline with MAE/RMSE/MAPE metrics, confidence intervals, CSV export, and explicit Experimental Baseline labeling when observations < 35 (e.g., Ragi).
   - **Supply-Demand Analysis**: Detects Potential Oversupply, Potential Shortage, and Unusual Arrival Spikes with a transparent Estimated Demand Index (explicitly noting that mandi arrivals measure physical supply, not direct consumer demand).
   - **Market Advisor**: Ranks eligible Karnataka APMCs by **Expected Net Return = Gross Selling Revenue − Transportation Cost − Mandi & Handling Fees**, with configurable lot size, freight rate, and cost assumptions.
   - **What-If Simulator**: Interactive counterfactual elasticity simulator clearly labeled as simulated estimates.
   - **SUCHAK AI Chatbot**: Server-side Gemini (`gemini-4-hydrogen`) assistant grounded in live database records with English, Kannada (`ಕನ್ನಡ`), and Hindi (`हिन्दी`) support.

2. **Live Full-Stack Runtime (`/server.ts` & `/suchak/backend/node/`)**:
   - Runs Express + Vite + `node:sqlite` (`suchak.db`) + `@google/genai` on port `3000` for immediate out-of-the-box execution in AI Studio and Node 22+.
   - Supports Agmarknet / APMC CSV uploads via `POST /api/data/import-csv` and in-app CSV importer.

3. **Python FastAPI Reference Backend (`/suchak/backend/fastapi`)**:
   - Complete FastAPI + SQLAlchemy 2.0 ORM + Alembic migrations + Pandas/NumPy/Scikit-learn/XGBoost pipeline + `data.gov.in` Agmarknet connector + Pytest suite for local Python & PostgreSQL deployments.

---

## Data Provenance & Honesty Policy

- Preloaded series are explicitly tagged `reference_benchmark` (`Karnataka APMC Reference Benchmark`).
- Crops with zero historical records (`arecanut`) display an empty state rather than fabricated prices.
- Crops with < 35 daily records (`ragi`, 21 days) are labeled **Experimental Baseline**.
- Supply-demand analysis marks demand as an **Estimated Demand Index** inferred from price-absorption elasticity.
- All What-If Simulator outputs are marked **Simulated Scenario Estimates**.

---

## Running Locally (Windows VS Code Terminal — PowerShell)

### Option A: Unified Node.js Full-Stack Server (Recommended Quickstart)
```powershell
# 1. Install dependencies
npm install

# 2. Configure environment variables
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY

# 3. Start full-stack dev server on http://localhost:3000
npm run dev
```

### Option B: Python FastAPI + PostgreSQL Backend (Local Python Stack)
```powershell
# 1. Create and activate Python virtual environment
cd suchak/backend/fastapi
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Configure environment
Copy-Item .env.example .env
# Edit .env with PostgreSQL DATABASE_URL (or keep SQLite fallback) and GEMINI_API_KEY

# 4. Run Alembic database migrations
alembic upgrade head

# 5. Start FastAPI server on http://localhost:8000
uvicorn app.main:app --reload --port 8000

# 6. Run backend tests
pytest
```

In a second VS Code terminal, start the frontend pointed at FastAPI:
```powershell
$env:VITE_API_BASE_URL="http://localhost:8000"
npx vite --port 3000
```
