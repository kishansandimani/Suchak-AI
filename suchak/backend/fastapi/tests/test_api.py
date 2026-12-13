from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"


def test_crops_endpoint():
    resp = client.get("/api/crops")
    assert resp.status_code == 200
    assert "crops" in resp.json()
    assert "districts" in resp.json()
