"""서버와 오프라인 HTML이 동일한 코드를 제공하도록 자산을 하나로 묶는다."""

from __future__ import annotations

import base64
import hashlib
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"


def digest(data):
    return (
        "'sha256-"
        + base64.b64encode(hashlib.sha256(data.encode()).digest()).decode("ascii")
        + "'"
    )


def bundle():
    def read(name):
        return (WEB / name).read_text(encoding="utf8")

    css = read("style.css")
    js = read("engine.js") + "\n" + read("screen.js")
    if "</script" in js.lower() or "</style" in css.lower():
        raise ValueError("스크립트와 스타일 닫는 태그를 확인하세요.")
    policy = f"default-src 'none'; connect-src 'none'; img-src data:; script-src {digest(js)}; style-src {digest(css)}; base-uri 'none'; form-action 'none'"
    page = read("index.html")
    for key, value in [("%%CSP%%", policy), ("%%CSS%%", css), ("%%JS%%", js)]:
        if page.count(key) != 1:
            raise ValueError(key)
        page = page.replace(key, value)
    return page.encode("utf8"), policy


if __name__ == "__main__":
    target = WEB.parents[1] / "dist" / "ScaleNote.html"
    target.parent.mkdir(exist_ok=True)
    target.write_bytes(bundle()[0])
    print(target)
