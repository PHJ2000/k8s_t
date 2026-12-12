// 스케일노트 · 브라우저 및 Node가 공유하는 결정적 15초 모델
export const STEP = 15,
  MAX_STEPS = 5760,
  MAX_BYTES = 1024 * 1024;
export const VERSION = "scale-note/1";
export const PRESETS = {
  lunch: "점심 피크",
  launch: "이벤트 급등",
  batch: "주기적 작업",
  calm: "일정한 수요",
};
export const BASE = Object.freeze({
  min: 1,
  max: 5,
  request: 100,
  limit: 200,
  target: 50,
  up: 4,
  down: 100,
  window: 300,
});
export const OPTION = Object.freeze({
  min: 2,
  max: 10,
  request: 150,
  limit: 300,
  target: 65,
  up: 4,
  down: 2,
  window: 90,
});
export const FIELDS = {
  min: ["최소 복제본", 1, 100, 1, "개"],
  max: ["최대 복제본", 1, 100, 1, "개"],
  request: ["CPU 요청", 50, 4000, 10, "m"],
  limit: ["CPU 상한", 50, 8000, 10, "m"],
  target: ["활용률 목표", 20, 95, 1, "%"],
  window: ["축소 안정화", 0, 900, 15, "초"],
  up: ["확장 기준", 1, 50, 1, "개"],
  down: ["축소 한도", 1, 100, 1, "개"],
};
export const ERROR = "입력값을 확인하세요.";
export function ensure(ok, text = ERROR) {
  if (!ok) throw new Error(text);
}
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const plain = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
export const inStep = (value, min, max, step = 1) =>
  Number.isInteger(value) &&
  value >= min &&
  value <= max &&
  (value - min) % step === 0;
export function policy(raw) {
  ensure(
    plain(raw) && Object.keys(raw).length === Object.keys(FIELDS).length,
    "정책에 필요한 8개 값을 확인하세요.",
  );
  const out = {};
  for (const [id, [label, min, max, step]] of Object.entries(FIELDS)) {
    ensure(
      own(raw, id) && inStep(raw[id], min, max, step),
      label +
        " 값은 " +
        min +
        "~" +
        max +
        " 범위에서 " +
        step +
        " 간격으로 입력하세요.",
    );
    out[id] = raw[id];
  }
  ensure(out.min <= out.max, "최소 복제본 수는 최대보다 클 수 없습니다.");
  ensure(out.request <= out.limit, "CPU 요청은 상한 이하여야 합니다.");
  return out;
}
export function trace(series) {
  ensure(
    Array.isArray(series) && series.length >= 4 && series.length <= MAX_STEPS,
    "수요는 4~5,760개 시점으로 준비하세요.",
  );
  const points = [];
  for (let i = 0; i < series.length; i++) {
    ensure(
      inStep(series[i], 0, 800000),
      i + 1 + "번째 수요가 0~800,000m 정수 범위를 벗어납니다.",
    );
    points.push(series[i]);
  }
  return points;
}
export function example(key) {
  ensure(own(PRESETS, key), "가상 수요 종류를 확인하세요.");
  const pulse = (m, start, top, end) =>
    Math.max(0, Math.min((m - start) / (top - start), (end - m) / (end - top)));
  return Array.from({ length: 120 }, (_, i) => {
    const m = i / 4;
    const base = 64 + 5 * Math.sin(i * 1.37) + 8 * Math.cos(i * 0.8);
    const peak =
      key === "lunch"
        ? 1050 * pulse(m, 4, 10, 17) + 500 * pulse(m, 14, 18, 25)
        : key === "launch"
          ? (m >= 5 && m < 9 ? 1620 : 0) +
            (m >= 15 && m < 17 ? 1770 : 0) +
            (m >= 23 && m < 27 ? 1300 : 0)
          : key === "batch"
            ? i % 24 >= 8 && i % 24 < 17
              ? 660
              : 0
            : 96;
    return Math.round(base + peak);
  });
}
function label(value) {
  ensure(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 64 &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value),
    "자료 이름을 확인하세요.",
  );
  return value.trim();
}
export function scenario(raw) {
  ensure(
    plain(raw) && raw.format === VERSION,
    "스케일노트 1.0 파일인지 확인하세요.",
  );
  ensure(
    inStep(raw.startup, 0, 300, STEP),
    "준비 시간은 0~300초 범위에서 15초 간격입니다.",
  );
  ensure(
    inStep(raw.budget, 0, 86400, STEP),
    "허용 시간은 0~86,400초 범위에서 15초 간격입니다.",
  );
  const preset = raw.preset;
  const demand = trace(raw.demand);
  ensure(
    preset === "custom" || own(PRESETS, preset),
    "수요 종류를 확인하세요.",
  );
  if (preset !== "custom")
    ensure(
      JSON.stringify(demand) === JSON.stringify(example(preset)),
      "예시의 수요와 실제 내용이 다릅니다. 수정한 수요는 CSV로 가져오세요.",
    );
  return {
    format: VERSION,
    preset,
    label: preset === "custom" ? label(raw.label) : PRESETS[preset],
    demand,
    startup: raw.startup,
    budget: raw.budget,
    a: policy(raw.a),
    b: policy(raw.b),
  };
}
export function initial() {
  return scenario({
    format: VERSION,
    preset: "lunch",
    demand: example("lunch"),
    a: BASE,
    b: OPTION,
    startup: 30,
    budget: 30,
  });
}
export function fromCsv(content) {
  ensure(
    typeof content === "string" && content.length <= MAX_BYTES,
    "CSV 파일은 1 MiB까지입니다.",
  );
  const parts = content
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n|\n|\r/);
  ensure(
    parts[0].trim() === "second,demand_mcpu",
    "첫 줄은 second,demand_mcpu 두 열이어야 합니다.",
  );
  const points = parts.slice(1).map((line, i) => {
    const cells = line
      .trim()
      .split(",")
      .map((s) => s.trim());
    ensure(
      cells.length === 2 && cells.every((v) => /^\d{1,6}$/.test(v)),
      i + 2 + "행 · 따옴표 없는 정수 두 개를 쉼표로 구분하세요.",
    );
    ensure(
      Number(cells[0]) === i * STEP,
      i +
        2 +
        "행 · " +
        i * STEP +
        "초의 값이 필요합니다. 0초부터 15초 간격을 지켜 주세요.",
    );
    return Number(cells[1]);
  });
  return trace(points);
}
export function demandCsv(values) {
  return (
    "\ufeffsecond,demand_mcpu\r\n" +
    trace(values)
      .map((v, i) => i * STEP + "," + v)
      .join("\r\n") +
    "\r\n"
  );
}
export function mmss(seconds) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60;
  return (
    (h ? String(h).padStart(2, "0") + ":" : "") +
    String(m).padStart(2, "0") +
    ":" +
    String(s).padStart(2, "0")
  );
}
export function simulate(values, params, startup = 30) {
  const p = policy(params);
  const demand = trace(values);
  ensure(inStep(startup, 0, 300, STEP), "준비 시간을 확인하세요.");
  return run(demand, p, startup, true);
}
function run(demand, p, startup, collect) {
  // 시점의 준비 복제본으로 그 구간을 처리하고 다음 구간의 목표 수를 결정한다.
  const lag = startup / STEP,
    windowTicks = p.window / STEP,
    goal100 = p.request * p.target;
  const pending = [],
    recent = [],
    rows = [];
  let current = p.min,
    peak = current,
    changes = 0,
    limited = 0,
    lost = 0,
    shortage = 0,
    podSeconds = 0,
    firstShort = -1,
    overGoal = 0;
  for (let i = 0; i < demand.length; i++) {
    const secs = i * STEP;
    while (pending.length && pending[0] <= i) pending.shift();
    const ready = current - pending.length;
    const capacity = ready * p.limit;
    const served = Math.min(capacity, demand[i]);
    const missing = demand[i] - served;
    // 10% 허용 범위는 부동소수 비교 대신 정수식으로 계산한다.
    const actual1000 = served * 1000;
    const grow = actual1000 > 11 * current * goal100;
    const shrink = pending.length === 0 && actual1000 < 9 * current * goal100;
    const raw = grow || shrink ? Math.ceil((served * 100) / goal100) : current;
    const bounded = Math.max(p.min, Math.min(p.max, raw));
    // 최근 권고 중 최댓값. 축소 제한으로 인해 기존보다 늘리지는 않는다.
    while (recent.length && recent[0][0] <= i - windowTicks) recent.shift();
    while (recent.length && recent.at(-1)[1] <= bounded) recent.pop();
    recent.push([i, bounded]);
    const smoothed =
      bounded < current ? Math.min(current, recent[0][1]) : bounded;
    const next = Math.max(
      current - p.down,
      Math.min(current + Math.max(p.up, current), smoothed),
    );
    if (raw > p.max) limited += STEP;
    if (served * 100 > ready * goal100) overGoal += STEP;
    if (missing) {
      shortage += STEP;
      lost += missing * STEP;
      if (firstShort < 0) firstShort = secs;
    }
    podSeconds += current * STEP;
    peak = Math.max(current, peak);
    if (collect)
      rows.push({
        second: secs,
        demand: demand[i],
        current,
        ready,
        capacity,
        served,
        missing,
        raw,
        bounded,
        smoothed,
        next,
        reason:
          raw > p.max
            ? "최대 제한"
            : raw < p.min
              ? "최소 유지"
              : smoothed !== bounded
                ? "축소 안정화"
                : next !== smoothed
                  ? "변화 속도 제한"
                  : next > current
                    ? "확장"
                    : next < current
                      ? "축소"
                      : pending.length
                        ? "준비 대기"
                        : "유지",
      });
    if (next !== current) changes++;
    if (next > current)
      for (let j = current; j < next; j++) pending.push(i + 1 + lag);
    else if (next < current)
      pending.splice(Math.max(0, pending.length - (current - next)));
    current = next;
  }
  return {
    rows,
    summary: {
      peak,
      changes,
      shortage,
      lost,
      limited,
      firstShort,
      overGoal,
      podSeconds,
      requestMsec: podSeconds * p.request,
      end: current,
    },
  };
}
export function compare(input) {
  const s = scenario(input);
  return {
    s,
    a: run(s.demand, s.a, s.startup, true),
    b: run(s.demand, s.b, s.startup, true),
  };
}
export function optimize(input) {
  const s = scenario(input),
    p = s.b;
  const mins = new Set(
    [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 80, 100, p.min, p.max].filter(
      (x) => x <= p.max,
    ),
  );
  const goals = new Set([40, 50, 55, 60, 65, 70, 75, 80, 85, p.target]);
  const windows = new Set([0, 60, 120, 300, p.window]);
  const smaller = (a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };
  let best = null,
    score = null,
    tried = 0,
    eligible = 0;
  for (const min of mins)
    for (const target of goals)
      for (const window of windows) {
        const choice = { ...p, min, target, window };
        const { summary: x } = run(s.demand, choice, s.startup, false);
        const fits = x.shortage <= s.budget;
        if (fits) eligible++;
        // 동점에는 유실량, 변경 횟수, 현재 설정과 차이가 작은 후보를 우선한다.
        const distance =
          Math.abs(min - p.min) +
          Math.abs(target - p.target) +
          Math.abs(window - p.window) / 15;
        const key = fits
          ? [0, x.requestMsec, x.lost, x.changes, distance]
          : [1, x.shortage, x.lost, x.requestMsec, x.changes, distance];
        if (!score || smaller(key, score)) {
          score = key;
          best = { policy: choice, summary: x, fits };
        }
        tried++;
      }
  return { ...best, tried, eligible };
}
export function resultCsv(input) {
  const { s, a, b } = compare(input);
  const metrics = [
    "current",
    "ready",
    "capacity",
    "served",
    "missing",
    "raw",
    "bounded",
    "smoothed",
    "next",
    "reason",
  ];
  const names = [
    "current",
    "ready",
    "capacity_mcpu",
    "served_mcpu",
    "short_mcpu",
    "recommendation",
    "bounded",
    "stabilized",
    "next",
    "reason",
  ];
  const header = [
    "second",
    "demand_mcpu",
    "startup_seconds",
    ...["a", "b"].flatMap((side) =>
      [...Object.keys(FIELDS), ...names].map((key) => side + "_" + key),
    ),
  ];
  const out = [header.join(",")];
  for (let i = 0; i < s.demand.length; i++) {
    const row = [i * STEP, s.demand[i], s.startup];
    for (const [cfg, data] of [
      [s.a, a],
      [s.b, b],
    ]) {
      row.push(
        ...Object.keys(FIELDS).map((key) => cfg[key]),
        ...metrics.map((k) => data.rows[i][k]),
      );
    }
    out.push(row.join(","));
  }
  return "\ufeff" + out.join("\r\n") + "\r\n";
}
export const APP = "scale-note";
export const APP_IMAGE = "scale-note:1.0.0";
export function manifestObjects(config) {
  const p = policy(config);
  const labels = { "app.kubernetes.io/name": APP };
  const adjust = (value, window = 0, twice = false) => ({
    stabilizationWindowSeconds: window,
    selectPolicy: "Max",
    policies: [
      { type: "Pods", value, periodSeconds: STEP },
      ...(twice ? [{ type: "Percent", value: 100, periodSeconds: STEP }] : []),
    ],
  });
  const probe = (path) => ({
    httpGet: { path, port: "http" },
    initialDelaySeconds: 2,
    periodSeconds: 5,
    timeoutSeconds: 2,
    failureThreshold: 3,
  });
  return {
    deployment: {
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { name: APP, labels },
      spec: {
        revisionHistoryLimit: 3,
        selector: { matchLabels: labels },
        template: {
          metadata: { labels },
          spec: {
            automountServiceAccountToken: false,
            enableServiceLinks: false,
            securityContext: {
              runAsNonRoot: true,
              runAsUser: 10001,
              runAsGroup: 10001,
              seccompProfile: { type: "RuntimeDefault" },
            },
            containers: [
              {
                name: APP,
                image: APP_IMAGE,
                imagePullPolicy: "IfNotPresent",
                securityContext: {
                  allowPrivilegeEscalation: false,
                  readOnlyRootFilesystem: true,
                  capabilities: { drop: ["ALL"] },
                },
                ports: [{ name: "http", containerPort: 8080, protocol: "TCP" }],
                resources: {
                  requests: { cpu: p.request + "m", memory: "128Mi" },
                  limits: { cpu: p.limit + "m", memory: "256Mi" },
                },
                readinessProbe: probe("/readyz"),
                livenessProbe: probe("/healthz"),
              },
            ],
          },
        },
      },
    },
    service: {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: APP, labels },
      spec: {
        type: "ClusterIP",
        selector: labels,
        ports: [
          { name: "http", port: 80, protocol: "TCP", targetPort: "http" },
        ],
      },
    },
    hpa: {
      apiVersion: "autoscaling/v2",
      kind: "HorizontalPodAutoscaler",
      metadata: { name: APP, labels },
      spec: {
        scaleTargetRef: {
          apiVersion: "apps/v1",
          kind: "Deployment",
          name: APP,
        },
        minReplicas: p.min,
        maxReplicas: p.max,
        metrics: [
          {
            type: "Resource",
            resource: {
              name: "cpu",
              target: { type: "Utilization", averageUtilization: p.target },
            },
          },
        ],
        behavior: {
          scaleUp: adjust(p.up, 0, true),
          scaleDown: adjust(p.down, p.window),
        },
      },
    },
  };
}
// 키와 문자열은 위의 고정 구조에서만 나온다. 임의 파일을 Kubernetes 명세로 보간하지 않는다.
function emitYaml(node, indent = 0) {
  const pad = " ".repeat(indent);
  if (Array.isArray(node))
    return node
      .map(
        (item) =>
          pad +
          "-" +
          (typeof item === "object"
            ? "\n" + emitYaml(item, indent + 2)
            : " " + JSON.stringify(item)),
      )
      .join("\n");
  return Object.entries(node)
    .map(
      ([k, v]) =>
        pad +
        k +
        ":" +
        (typeof v === "object"
          ? "\n" + emitYaml(v, indent + 2)
          : " " + JSON.stringify(v)),
    )
    .join("\n");
}
export function manifests(p) {
  return Object.fromEntries(
    Object.entries(manifestObjects(p)).map(([key, value]) => [
      key,
      emitYaml(value) + "\n",
    ]),
  );
}
export function fullYaml(p) {
  return (
    "# Scale Note · example only · review image, capacity, namespace and resource names before use\n" +
    Object.values(manifests(p)).join("---\n")
  );
}
