const { chromium, firefox, webkit } = require("playwright");
const engineName = process.env.ENGINE || "chromium";
const browserType = [chromium, firefox, webkit].find((b) => b.name() === engineName);
if (!browserType) throw Error("ENGINE must be chromium, firefox or webkit");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { tmpdir } = require("node:os");
const { mkdtemp, rm, readFile } = require("node:fs/promises");
const assert = require("node:assert/strict");

async function exercise(browser, engine, temp, width, url) {
  const page = await browser.newPage({
    viewport: { width, height: width > 900 ? 940 : 844 },
    locale: "ko-KR",
  });
  const calls = [],
    failures = [];
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("request", (req) => {
    if (!req.isNavigationRequest() && !req.url().startsWith("data:"))
      calls.push(req.method());
  });
  page.on("console", (e) => {
    if (e.type() === "error") failures.push(e.text().slice(0, 120));
  });
  const click = (sel) => page.locator(sel).click();
  const fill = (sel, v) => page.locator(sel).fill(String(v));
  const value = (sel) => page.locator(sel).inputValue();
  const wait = (sel) => page.locator(sel).first().waitFor();
  async function save(sel) {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click(sel),
    ]);
    const target = join(temp, file.suggestedFilename());
    await file.saveAs(target);
    return readFile(target, "utf8");
  }
  async function upload(name, text) {
    await page.locator("#file").setInputFiles({
      name,
      mimeType: name.endsWith(".csv") ? "text/csv" : "application/json",
      buffer: Buffer.from(text),
    });
    await click("#load");
  }
  const controls = async () => {
    if (!(await page.locator("#editor").isVisible()))
      await click("#toggleSettings");
  };
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  await page.goto(url);
  await wait("#chart svg");
  await fits();
  assert.match(await page.locator("#message").innerText(), /1분 15초/);
  await click("[data-mode=capacity]");
  assert.equal(await page.locator(".line").count(), 3);
  await page.locator("#instant").press("ArrowRight");
  assert.equal(await page.locator("#clock").textContent(), "09:45");
  await click("#earlier");
  assert.equal(await page.locator("#clock").textContent(), "09:30");
  await click("#next");
  await click("#table button:first-of-type >> nth=0");
  await click("#previous");
  const baseCsv = await save("#sample");
  assert.deepEqual(engine.fromCsv(baseCsv), engine.initial().demand);
  console.log(width, "차트와 시점·표 이동, 수요 CSV");
  await controls();
  await fill("#b-min", 50);
  await wait("#invalid");
  assert.ok(await page.locator("#export").isDisabled());
  assert.ok(await page.locator("#results").isHidden());
  await fill("#b-min", 2);
  await click("#find");
  await wait("#use");
  await click("#use");
  await controls();
  assert.equal(await value("#b-target"), "85");
  await click("#undo");
  assert.equal(await value("#b-target"), "65");
  await click("#swap");
  await controls();
  assert.equal(await value("#a-request"), "150");
  await click("#copy");
  await controls();
  assert.equal(await value("#b-request"), "150");
  await click("#reset");
  await click("#restore");
  assert.equal(await value("#a-request"), "100");
  console.log(width, "오류 차단, 후보 적용·되돌리기, 정책 복사·교환·초기화");
  await click("#open");
  await upload("bad.csv", "second,demand_mcpu\n0,1\n30,9\n45,11\n60,8");
  await wait("#issue:not(:empty)");
  assert.match(await page.locator("#issue").innerText(), /15초/);
  assert.match(await page.locator("#message").innerText(), /1분 15초/);
  const trace = Array.from({ length: 5760 }, (_, i) =>
    i % 2 === 0 ? 800000 : 0,
  );
  const data = engine.demandCsv(trace);
  await upload("day.csv", data);
  await click("#confirm");
  await click("[data-mode=capacity]");
  await fits();
  await page.locator("#instant").press("End");
  assert.equal(await page.locator("#clock").textContent(), "23:59:45");
  await click("#export");
  const json = await save("#out-json");
  const previous = engine.scenario(JSON.parse(json));
  assert.deepEqual(previous.demand, trace);
  assert.equal(await save("#out-csv"), engine.resultCsv(previous));
  assert.equal(await save("#out-yaml"), engine.fullYaml(previous.b));
  await click("#close");
  console.log(width, "업로드 복구, 5,760개 시점, 계산기와 JSON·CSV·YAML 동일");
  await click("#open");
  await upload("reject.json", "{");
  await wait("#issue:not(:empty)");
  await upload(
    "plan.json",
    JSON.stringify({
      ...previous,
      label: "<b>직접 입력 자료</b>",
      demand: [0, 0, 0, 0],
    }),
  );
  assert.equal(await page.locator("#contents b").count(), 0);
  await click("#confirm");
  await wait("#table .blank");
  assert.equal(await page.locator("#print-summary b").count(), 0);
  await click("#changes");
  assert.equal(await page.locator("#table tbody tr").count(), 4);
  await click("#export");
  await save("#out-json");
  await click("#close");
  await click("#explain");
  await wait("#contents a");
  await page.keyboard.press("Escape");
  await fits();
  assert.deepEqual(failures, []);
  assert.deepEqual(calls, []);
  console.log(width, "잘못된 JSON, 텍스트 표시, 수요 0, 외부 요청 없음");
  await page.close();
}
async function main() {
  const url =
    process.env.SCALENOTE_URL ||
    pathToFileURL(resolve("dist/ScaleNote.html")).href;
  if (
    process.env.SCALENOTE_URL &&
    !/^http:\/\/127\.0\.0\.1:[0-9]+\/$/.test(url)
  )
    throw Error("로컬 서버 주소가 필요합니다.");
  const engine = await import("../app/web/engine.js");
  const temp = await mkdtemp(join(tmpdir(), "sn-browser-"));
  const browser = await browserType.launch({
    channel: engineName === "chromium" ? process.env.PLAYWRIGHT_CHANNEL : undefined,
  });
  try {
    for (const w of [1376, 390, 320])
      await exercise(browser, engine, temp, w, url);
  } finally {
    await browser.close();
    await rm(temp, { recursive: true });
  }
}
main().catch((e) => {
  console.error(
    e.name,
    e.message.slice(0, 420),
    e.stack
      .split("\n")
      .filter((l) => l.includes("browser.cjs"))
      .slice(-2),
  );
  process.exitCode = 1;
});
