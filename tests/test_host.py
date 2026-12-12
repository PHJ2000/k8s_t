"""일반 HTTP 계약과 오프라인 빌드 경계를 확인한다."""

import base64
import hashlib
import re
import unittest

import httpx

from app.bundle import bundle
from app.main import app


class HostTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.c = await self.enterAsyncContext(
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1"
            )
        )

    async def test_bundle_integrity(self):
        raw, csp = bundle()
        response = await self.c.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(raw, response.content)
        self.assertEqual(response.headers["vary"], "Accept")
        self.assertTrue(response.headers["content-security-policy"].startswith(csp))
        self.assertIn("connect-src 'none'", csp)
        self.assertNotIn(b"%%JS%%", raw)
        for tag in (b"style", b"script"):
            body = re.search(
                b"<" + tag + b"[^>]*>(.*?)</" + tag + b">", raw, re.DOTALL
            )[1]
            self.assertIn(
                "sha256-"
                + base64.b64encode(hashlib.sha256(body).digest()).decode("ascii"),
                csp,
            )

    async def test_health_and_metrics(self):
        self.assertEqual((await self.c.get("/healthz")).json()["status"], "up")
        self.assertEqual((await self.c.get("/readyz")).json()["status"], "ready")

        def hits(raw):
            return int(
                re.search(r"^scalenote_page_requests_total (\d+)$", raw, re.MULTILINE)[
                    1
                ]
            )

        start = hits((await self.c.get("/metrics")).text)
        await self.c.get("/")
        self.assertEqual(hits((await self.c.get("/metrics")).text), start + 1)

    async def test_json_compatibility(self):
        item = (await self.c.get("/", headers={"accept": "application/json"})).json()
        self.assertEqual(item["message"], "Hello from FastAPI in Kubernetes!")

    async def test_no_upload_or_remote_action(self):
        self.assertEqual((await self.c.post("/", json={})).status_code, 405)
        self.assertEqual((await self.c.get("/docs")).status_code, 404)
        self.assertEqual((await self.c.post("/deploy")).status_code, 404)
