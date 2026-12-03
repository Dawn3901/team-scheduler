"""CSP/安全头回归：收紧后不能被无意放宽。"""

from fastapi.testclient import TestClient

from app.main import API_CSP, WEB_CSP, app


def test_web_csp_is_strict():
    assert "script-src 'self'" in WEB_CSP
    assert "script-src-attr 'none'" in WEB_CSP
    assert "connect-src 'self'" in WEB_CSP
    assert "ws: wss:" not in WEB_CSP
    assert "frame-src 'none'" in WEB_CSP
    assert "object-src 'self'" in WEB_CSP
    assert "frame-ancestors 'none'" in WEB_CSP


def test_api_and_web_responses_carry_headers():
    with TestClient(app) as client:
        api = client.get("/health")
        assert api.headers["Content-Security-Policy"] == API_CSP
        assert api.headers["X-Content-Type-Options"] == "nosniff"
        assert api.headers["X-Frame-Options"] == "DENY"

        # 非 API 路径也由中间件加 Web CSP；404 也不应回退到无 CSP。
        web = client.get("/not-a-real-page")
        assert web.headers["Content-Security-Policy"] == WEB_CSP
        assert web.headers["Referrer-Policy"] == "no-referrer"
