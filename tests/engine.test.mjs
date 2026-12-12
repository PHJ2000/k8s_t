import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  BASE,
  OPTION,
  initial,
  fromCsv,
  demandCsv,
  simulate,
  compare,
  scenario,
  policy,
  optimize,
  resultCsv,
  fullYaml,
  manifestObjects,
  example,
  mmss,
} from "../app/web/engine.js";

test("실습 기준과 예상된 점심 피크 수치", () => {
  const { a, b } = compare(initial());
  assert.deepEqual(
    [
      a.summary.peak,
      a.summary.changes,
      a.summary.shortage,
      a.summary.lost,
      a.summary.firstShort,
      a.summary.requestMsec,
    ],
    [5, 7, 75, 5175, 570, 789000],
  );
  assert.deepEqual(
    [
      b.summary.peak,
      b.summary.changes,
      b.summary.shortage,
      b.summary.lost,
      b.summary.requestMsec,
    ],
    [10, 17, 0, 0, 1332000],
  );
});
test("0 수요는 최소 복제본 유지", () => {
  const x = simulate([0, 0, 0, 0], OPTION, 0);
  assert.equal(x.summary.changes, 0);
  assert.equal(x.summary.shortage, 0);
  assert.equal(x.summary.podSeconds, 120);
  assert.equal(x.summary.requestMsec, 18000);
});
test("목표와 10% 오차 경계, 올림", () => {
  for (const [value, count] of [
    [50, 1],
    [55, 1],
    [56, 2],
    [120, 3],
    [200, 4],
  ]) {
    assert.equal(simulate([value, 0, 0, 0], BASE, 0).rows[0].next, count);
  }
});
test("CPU 상한, 준비 지연, 부족량 적분", () => {
  const x = simulate([400, 400, 400, 400], BASE, 30);
  assert.deepEqual(
    x.rows.map((v) => v.ready),
    [1, 1, 1, 4],
  );
  assert.deepEqual(
    x.rows.map((v) => v.current),
    [1, 4, 4, 4],
  );
  assert.equal(x.summary.shortage, 45);
  assert.equal(x.summary.lost, 9000);
  assert.equal(x.rows.at(-1).next, 5);
});
test("확장 기준 또는 100% 중 큰 값, 축소 한도와 안정화", () => {
  const p = { ...BASE, max: 30, limit: 4000, up: 1, down: 1, window: 30 };
  const x = simulate([5000, 5000, 5000, 0, 0, 0], p, 0);
  assert.deepEqual(
    x.rows.map((r) => r.next),
    [2, 4, 8, 8, 7, 6],
  );
  assert.equal(x.rows[3].smoothed, 8);
  assert.equal(
    simulate([5000, 0, 0, 0], { ...p, up: 4, window: 0 }, 0).rows[0].next,
    5,
  );
});
test("24시간 한계와 시간 표시", () => {
  const series = Array(5760).fill(800000);
  assert.deepEqual(fromCsv(demandCsv(series)), series);
  assert.equal(simulate(series, BASE, 300).summary.shortage, 86400);
  assert.equal(mmss(86385), "23:59:45");
  assert.equal(mmss(86400), "24:00:00");
  assert.throws(() => simulate([...series, 0], BASE));
});
test("시점 간격, 내용, 열 검사", () => {
  const valid = "second,demand_mcpu\n0,0\n15,12\n30,34\n45,56";
  assert.deepEqual(fromCsv("\ufeff" + valid), [0, 12, 34, 56]);
  for (const bad of [
    "",
    "second,demand_mcpu\n0,4",
    valid.replace("15,", "16,"),
    valid.replace("30,", "15,"),
    valid.replace("15,12", "15,1,2"),
    valid.replace("34", "-3"),
    valid.replace("56", "800001"),
    valid.replace("56", "=2+3"),
    valid.replace("56", "3.6"),
    valid.replace("56", "1e2"),
    valid.replace("45,56", "45,"),
  ])
    assert.throws(() => fromCsv(bad));
});
test("정책과 저장 시나리오 무결성 검사", () => {
  const s = initial();
  assert.deepEqual(scenario(JSON.parse(JSON.stringify(s))), s);
  for (const change of [
    { target: 0 },
    { request: 300 },
    { window: 22 },
    { min: 6 },
    { up: 51 },
    { limit: 12 },
    { min: "1" },
    { target: NaN },
    { other: 44 },
  ])
    assert.throws(() => policy({ ...BASE, ...change }));
  for (const change of [
    { format: "next" },
    { preset: "constructor" },
    { demand: example("launch") },
    { startup: 33 },
    { budget: -1 },
    { preset: "custom", label: "\u202eunsafe" },
  ])
    assert.throws(() => scenario({ ...s, ...change }));
});
test("후보는 원본을 바꾸지 않으며 전체 재계산과 일치", () => {
  const s = initial(),
    original = JSON.stringify(s);
  const pick = optimize(s);
  assert.equal(JSON.stringify(s), original);
  assert.equal(pick.fits, true);
  assert.ok(pick.summary.requestMsec <= compare(s).b.summary.requestMsec);
  assert.equal(pick.tried, 315);
  assert.deepEqual(
    pick.summary,
    simulate(s.demand, pick.policy, s.startup).summary,
  );
});
test("모든 후보가 허용 시간을 넘기는 경우", () => {
  const s = {
    ...initial(),
    preset: "custom",
    budget: 0,
    demand: [800000, 800000, 800000, 800000],
  };
  const pick = optimize(s);
  assert.equal(pick.fits, false);
  assert.equal(pick.eligible, 0);
  assert.equal(pick.summary.shortage, 60);
});
test("내보내기는 시점과 각 정책 값, 모든 핵심 지표를 보존", () => {
  const s = initial(),
    lines = resultCsv(s).trim().split("\r\n");
  assert.equal(lines.length, 121);
  const columns = lines.shift().split(",");
  assert.equal(columns.length, new Set(columns).size);
  for (const [index, row] of lines.entries()) {
    const cells = row.split(",");
    assert.equal(cells.length, columns.length);
    assert.equal(+cells[0], index * 15);
    assert.equal(+cells[1], s.demand[index]);
    assert.equal(+cells[columns.indexOf("b_window")], s.b.window);
  }
});
test("HPA가 관리하는 원본의 복제본 수를 강제하지 않음", () => {
  const { deployment, service, hpa } = manifestObjects(OPTION);
  assert.ok(!Object.hasOwn(deployment.spec, "replicas"));
  assert.equal(
    deployment.spec.template.spec.containers[0].resources.requests.cpu,
    "150m",
  );
  assert.equal(service.spec.type, "ClusterIP");
  assert.equal(hpa.spec.behavior.scaleDown.stabilizationWindowSeconds, 90);
  assert.equal(hpa.spec.metrics[0].resource.target.averageUtilization, 65);
  assert.equal(fullYaml(BASE).split("\n---\n").length, 3);
});
test("임의 입력 120개를 독립적인 이력 조회 방식으로 대조", () => {
  let seed = 16729;
  const rand = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let trial = 0; trial < 120; trial++) {
    const demand = Array.from({ length: 240 }, () => rand(15000));
    const req = 50 + rand(40) * 10;
    const p = {
      min: 1 + rand(5),
      max: 10 + rand(90),
      window: rand(30) * 15,
      target: 20 + rand(76),
      request: req,
      limit: req + rand(90) * 10,
      up: 1 + rand(10),
      down: 1 + rand(10),
    };
    const startup = rand(12) * 15;
    const x = simulate(demand, p, startup);
    const readyTimes = Array(p.min).fill(0),
      history = [];
    let requested = 0,
      missing = 0;
    for (const r of x.rows) {
      const now = readyTimes.length,
        ready = readyTimes.filter((t) => t <= r.second).length;
      assert.equal(r.ready, ready);
      assert.equal(r.current, now);
      const handled = Math.min(r.demand, ready * p.limit);
      requested += now * p.request * 15;
      missing += 15 * (r.demand - handled);
      const ratio = (handled * 100) / (now * p.request * p.target);
      let want =
        ratio > 1.1 || (ratio < 0.9 && now === ready)
          ? Math.ceil((handled * 100) / (p.request * p.target))
          : now;
      want = Math.min(p.max, Math.max(p.min, want));
      history.push({ time: r.second, want });
      if (want < now)
        want = Math.min(
          now,
          Math.max(
            want,
            ...history
              .filter((v) => v.time > r.second - p.window)
              .map((v) => v.want),
          ),
        );
      const target = Math.min(
        Math.max(want, now - p.down),
        Math.max(now + p.up, now * 2),
      );
      assert.equal(r.next, target);
      while (readyTimes.length < target)
        readyTimes.push(r.second + 15 + startup);
      readyTimes.length = target;
      assert.ok(r.current >= p.min && r.current <= p.max && r.ready > 0);
    }
    assert.equal(x.summary.requestMsec, requested);
    assert.equal(x.summary.lost, missing);
  }
});
test("명령줄 비교 파일과 재실행 덮어쓰기 방지", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scale-check-"));
  try {
    const input = join(dir, "sample.csv"),
      out = join(dir, "results");
    await writeFile(input, demandCsv([1, 2, 3, 4]));
    const run = () =>
      spawnSync(process.execPath, ["cli.mjs", "compare", out, input]);
    assert.equal(run().status, 0);
    const s = JSON.parse(await readFile(join(out, "scenario.json"), "utf8"));
    assert.deepEqual(s.demand, [1, 2, 3, 4]);
    assert.equal(
      await readFile(join(out, "timeline.csv"), "utf8"),
      resultCsv(s),
    );
    await writeFile(join(out, "summary.json"), "original");
    assert.equal(run().status, 2);
    assert.equal(await readFile(join(out, "summary.json"), "utf8"), "original");
  } finally {
    await rm(dir, { recursive: true });
  }
});
