from fastapi.testclient import TestClient

from app.desktop import create_app


def desktop_client(tmp_path) -> TestClient:
    web = tmp_path / "out"
    (web / "einstellungen").mkdir(parents=True)
    (web / "_next" / "static").mkdir(parents=True)
    (web / "index.html").write_text("<html>Start</html>", encoding="utf-8")
    (web / "404.html").write_text("<html>Fehlt</html>", encoding="utf-8")
    (web / "einstellungen.html").write_text("<html>Einstellungen</html>", encoding="utf-8")
    (web / "einstellungen" / "wissen.html").write_text("<html>Wissen</html>", encoding="utf-8")
    (web / "_next" / "static" / "a.js").write_text("1", encoding="utf-8")
    (tmp_path / "geheim.txt").write_text("privat", encoding="utf-8")
    return TestClient(create_app(web), base_url="http://127.0.0.1:3000")


def test_pages_and_api_share_one_address(tmp_path):
    client = desktop_client(tmp_path)
    assert "Start" in client.get("/").text
    assert "Einstellungen" in client.get("/einstellungen").text
    assert "Wissen" in client.get("/einstellungen/wissen").text
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.get("/api/gibt-es-nicht").headers["content-type"] == "application/json"
    script = client.get("/_next/static/a.js")
    assert script.headers["content-type"].startswith("text/javascript") and "cache-control" not in script.headers
    assert client.get("/").headers["cache-control"] == "no-cache"


def test_unknown_pages_foreign_hosts_and_other_files_stay_closed(tmp_path):
    client = desktop_client(tmp_path)
    missing = client.get("/gibt-es-nicht")
    assert missing.status_code == 404 and "Fehlt" in missing.text
    assert client.get("/%2e%2e/geheim.txt").status_code == 404
    assert client.get("/", headers={"host": "boese.example"}).status_code == 400
    assert client.get("/api/health", headers={"host": "boese.example"}).status_code == 400
    assert client.get("/api/health", headers={"origin": "https://boese.example"}).status_code == 403
