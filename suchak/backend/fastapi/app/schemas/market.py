from pydantic import BaseModel, Field


class SimulationRequest(BaseModel):
    crop: str = "tomato"
    marketId: int
    arrivalDeltaPct: float = Field(ge=-60, le=100)
    demandDeltaPct: float = Field(ge=-60, le=100)
    periodDays: int = Field(default=14, ge=3, le=60)
    quantityQtl: float = Field(default=15, ge=1, le=1000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1200)
    language: str = Field(default="en", pattern="^(en|kn|hi)$")
    history: list[dict[str, str]] = Field(default_factory=list)
