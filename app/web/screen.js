// app.bundle이 위에 engine.js를 포함한다. 외부 리소스, 저장소, 네트워크 요청을 사용하지 않는다.
const $ = (id) => document.getElementById(id);
const h = (value) =>
  String(value ?? "").replace(
    /[<>&'"]/g,
    (ch) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
const shapes = {
  save: "M4 4h12l4 4v12H4ZM8 4v6h8V4M8 20v-6h8v6",
  local: "M3 4h18v13H3ZM9 20h6M12 17v3m-3-10 2 2 4-4",
  upload: "M12 16V3M7 8l5-5 5 5M4 15v6h16v-6",
  download: "M12 3v13m-5-5 5 5 5-5M4 15v6h16v-6",
  help: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3v.2",
  activity: "M2 12h5l4-9 4 18 3-9h4",
  reset: "M3 4v7h7M3 11a9 9 0 1 1 4 9",
  swap: "M3 8h17l-4-4m5 12H4l4 4",
  spark:
    "M9 4c0 6-2 8-7 8 5 0 7 2 7 8 0-6 2-8 7-8-5 0-7-2-7-8Zm10-2v6m-3-3h6m-3 10v5m-2.5-2.5h5",
  next: "m9 5 7 7-7 7",
  prev: "m15 5-7 7 7 7",
  close: "m6 6 12 12M6 18 18 6",
  table: "M3 4h18v16H3Zm0 5h18M3 14h18M9 9v11m6-11v11",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6Zm11-3h1",
  code: "M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18",
  note: "M6 2h9l4 4v16H6zM14 2v5h5M9 12h7m-7 4h5",
};
const icon = (key) =>
  '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="' +
  shapes[key] +
  '"/></svg>';
document
  .querySelectorAll("[data-icon]")
  .forEach((node) => (node.outerHTML = icon(node.dataset.icon)));
const fmt = (n, d = 0) =>
  n.toLocaleString("ko-KR", { maximumFractionDigits: d });
const seconds = (n) =>
  n >= 3600
    ? Math.floor(n / 3600) + "시간" + (n % 3600 ? " " + seconds(n % 3600) : "")
    : n >= 60
      ? Math.floor(n / 60) + "분" + (n % 60 ? " " + (n % 60) + "초" : "")
      : n + "초";
const requestMinutes = (x) => x.requestMsec / 60000;
const pct = (a, b) =>
  a
    ? Math.abs(b - a) / a < 0.0005
      ? "0.05% 미만"
      : fmt((Math.abs(b - a) / a) * 100, 1) + "%"
    : "—";
const modes = {
  replicas: "복제본 변화",
  capacity: "수요와 처리 상한",
  request: "요청한 CPU",
};
const pointsPerPage = 8;
const dialog = $("dialog");
let current = initial(),
  result = null,
  mode = "replicas",
  cursor = 38,
  tablePage = 0,
  toastId,
  geometry = null,
  frame,
  custom = null,
  changed = false,
  undo = null;
const mobile = matchMedia("(max-width:820px)");
function editor(open) {
  $("toggleSettings").textContent = open
    ? "정책 설정 접기"
    : "A · B 정책 설정 열기";
  $("toggleSettings").setAttribute("aria-expanded", String(open));
  $("editor").hidden = !open;
}
function toast(message) {
  $("status").textContent = message;
  $("status").hidden = false;
  clearTimeout(toastId);
  toastId = setTimeout(() => ($("status").hidden = true), 3800);
}
function modal(title, body) {
  $("title").textContent = title;
  $("contents").innerHTML = body;
  $("issue").textContent = "";
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function download(name, text, type) {
  const url = URL.createObjectURL(
    new Blob([text], { type: type + ";charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function options(entries, selected) {
  return entries
    .map(
      ([k, title]) =>
        '<option value="' +
        h(k) +
        '" ' +
        (String(k) === String(selected) ? "selected" : "") +
        ">" +
        h(title) +
        "</option>",
    )
    .join("");
}
function fieldHtml() {
  $("fields").innerHTML = Object.entries(FIELDS)
    .map(
      ([k, [title, min, max, step, unit]]) =>
        '<div class="field"><span>' +
        title +
        '<span class="suffix">' +
        unit +
        "</span></span>" +
        ["a", "b"]
          .map(
            (key) =>
              '<input class="' +
              key +
              '" type="number" id="' +
              key +
              "-" +
              k +
              '" inputmode="numeric" required min="' +
              min +
              '" max="' +
              max +
              '" step="' +
              step +
              '" aria-label="' +
              key.toUpperCase() +
              " " +
              title +
              " (" +
              unit +
              ')" title="' +
              min +
              "~" +
              max +
              ", " +
              step +
              ' 간격">',
          )
          .join("") +
        "</div>",
    )
    .join("");
}
function fill() {
  if (current.preset === "custom")
    custom = { label: current.label, demand: current.demand };
  const list = Object.entries(PRESETS);
  if (custom) list.push(["custom", custom.label]);
  $("trace").innerHTML = options(list, current.preset);
  $("delay").innerHTML = options(
    Array.from({ length: 21 }, (_, i) => [i * STEP, seconds(i * STEP)]),
    current.startup,
  );
  $("budget").innerHTML = options(
    [...new Set([0, 15, 30, 60, 120, 180, 300, 600, current.budget])]
      .sort((a, b) => a - b)
      .map((t) => [t, seconds(t)]),
    current.budget,
  );
  for (const key of ["a", "b"])
    for (const name of Object.keys(FIELDS))
      $(key + "-" + name).value = current[key][name];
}
function collect() {
  const raw = {
    ...current,
    startup: Number($("delay").value),
    budget: Number($("budget").value),
  };
  for (const field of $("fields").querySelectorAll("input"))
    field.removeAttribute("aria-invalid");
  for (const side of ["a", "b"]) {
    raw[side] = {};
    for (const name of Object.keys(FIELDS)) {
      const el = $(side + "-" + name);
      if (!el.validity.valid) el.setAttribute("aria-invalid", "true");
      raw[side][name] = el.valueAsNumber;
    }
    try {
      policy(raw[side]);
    } catch (err) {
      for (const [lo, hi] of [
        ["min", "max"],
        ["request", "limit"],
      ]) {
        if (raw[side][lo] > raw[side][hi])
          for (const n of [lo, hi])
            $(side + "-" + n).setAttribute("aria-invalid", "true");
      }
      throw Error(side.toUpperCase() + " · " + err.message);
    }
  }
  return scenario(raw);
}
function calculate() {
  const max = Math.max(...current.demand);
  $("meta").textContent =
    seconds(current.demand.length * STEP) +
    " · 최대 " +
    fmt(max) +
    "m · " +
    (current.preset === "custom" ? "가져온 수요" : "가상 수요");
  let issue = "";
  try {
    current = collect();
    result = compare(current);
  } catch (err) {
    result = null;
    issue = err.message;
  }
  $("invalid").textContent = issue;
  $("results").hidden = !result;
  $("empty").hidden = Boolean(result);
  document
    .querySelectorAll("[data-output]")
    .forEach((el) => (el.disabled = !result));
  if (!result) {
    editor(true);
    return;
  }
  tablePage = 0;
  cursor = Math.max(0, Math.min(cursor, current.demand.length - 1));
  summary();
  chart();
  renderTable();
  printSummary();
}
function summary() {
  const a = result.a.summary,
    b = result.b.summary;
  const delta = b.shortage - a.shortage,
    cost = requestMinutes(b) - requestMinutes(a);
  const loss =
    delta === 0
      ? "두 안의 부족 시간은 같습니다"
      : delta < 0
        ? "B에서 부족 시간이 <strong>" +
          seconds(-delta) +
          " 줄어듭니다</strong>"
        : "B에서 부족 시간이 <strong>" +
          seconds(delta) +
          " 늘어납니다</strong>";
  const use =
    cost === 0
      ? "요청 CPU는 같습니다"
      : "B의 요청 CPU는 A보다 <strong>" +
        pct(a.requestMsec, b.requestMsec) +
        (cost > 0 ? " 많습니다" : " 적습니다") +
        "</strong>";
  $("message").innerHTML =
    icon("activity") + "<span>" + loss + ". " + use + ".</span>";
  const card = (title, unit, x, y, places = 0, rank = true) => {
    const change = y - x;
    const sign = change > 0 ? "+" : change < 0 ? "−" : "";
    return (
      '<article class="card"><h3>' +
      title +
      '</h3><div class="value">B ' +
      fmt(y, places) +
      "<small>" +
      unit +
      '</small></div><div class="baseline"><span>A ' +
      fmt(x, places) +
      unit +
      '</span><span class="delta ' +
      (rank && change ? (change < 0 ? "positive" : "negative") : "") +
      '">' +
      (change ? sign + fmt(Math.abs(change), places) + unit : "같음") +
      "</span></div></article>"
    );
  };
  $("cards").innerHTML =
    card("CPU 부족 시간", "초", a.shortage, b.shortage) +
    card("요청 CPU 총량", "코어·분", requestMinutes(a), requestMinutes(b), 4) +
    card("최대 복제본", "개", a.peak, b.peak, 0, false) +
    card("규모 변경", "회", a.changes, b.changes, 0, false);
}
function axis(max) {
  const guess = max / 4,
    unit = 10 ** Math.floor(Math.log10(Math.max(1, guess)));
  const step =
    ([1, 2, 3, 4, 5, 6, 8, 10].find((n) => n * unit >= guess) || 10) * unit;
  return step;
}
function plotValue(key, i) {
  const item = result[key].rows[i];
  return mode === "replicas"
    ? item.current
    : mode === "capacity"
      ? item.capacity
      : item.current * current[key].request;
}
function chart(event) {
  if (!result) return;
  // beforeprint가 뷰포트를 A4로 전환하기 전에 발생하는 브라우저에서도 같은 축을 쓴다.
  const paper = event?.type === "beforeprint" || matchMedia("print").matches;
  const count = current.demand.length;
  const width = paper
    ? 686
    : Math.max(224, Math.floor($("chart").getBoundingClientRect().width));
  const height = paper
    ? 206
    : matchMedia("(max-width:640px)").matches
      ? 200
      : 245;
  const suffix = mode === "replicas" ? "개" : "m";
  const values = ["a", "b"].map((k) =>
    result[k].rows.map((_, i) => plotValue(k, i)),
  );
  if (mode === "capacity") values.push(current.demand);
  const high = Math.max(...values.map((a) => Math.max(...a)));
  const step = axis(high),
    top = Math.max(2, Math.ceil(high / step)) * step;
  const left = 18 + (fmt(top).length + 1) * 7,
    right = width - 23,
    base = height - 31;
  const x = (i) => left + (i * (right - left)) / count;
  const y = (n) => base - ((base - 13) * n) / top;
  const f = (n) => Math.round(10 * n) / 10;
  geometry = { x, y, left, right, width, height };
  $("chart-title").textContent = modes[mode];
  $("legend").innerHTML = [
    ["a", "A 기준안"],
    ["b", "B 비교안"],
    ...(mode === "capacity" ? [["demand", "총 수요"]] : []),
    ["short", "한쪽 이상 부족"],
  ]
    .map(
      ([k, v]) =>
        '<span class="legend-item"><span class="swatch ' +
        k +
        '"></span>' +
        v +
        "</span>",
    )
    .join("");
  $("chart-note").textContent =
    mode === "replicas"
      ? "실행 목표에 준비 중인 복제본도 포함합니다. 주황 구간은 한쪽 이상에서 수요가 준비된 CPU 상한을 넘은 시점입니다."
      : mode === "capacity"
        ? "준비된 복제본 수에 복제본당 CPU 상한을 곱합니다. 실제 성능과 처리량은 실행 환경에 따라 달라집니다."
        : "요청 CPU는 현재 목표 복제본 수에 복제본당 요청량을 곱한 값입니다. 실제 사용량과 다를 수 있습니다.";
  const svg = [
    '<svg viewBox="0 0 ' + width + " " + height + '" aria-hidden="true">',
  ];
  for (let i = 0; i <= top; i += step) {
    svg.push(
      '<path class="grid" d="M' +
        left +
        " " +
        f(y(i)) +
        "H" +
        right +
        '"/><text x="' +
        (left - 9) +
        '" y="' +
        f(y(i) + 4) +
        '" text-anchor="end">' +
        fmt(i) +
        suffix +
        "</text>",
    );
  }
  const labels = Math.max(
    2,
    Math.min(
      count,
      Math.floor((right - left) / (count * STEP >= 3600 ? 82 : 57)),
      6,
    ),
  );
  for (let j = 0; j <= labels; j++) {
    const tick = Math.round((count * j) / labels);
    svg.push(
      '<text x="' +
        (j === labels ? width - 3 : j === 0 ? left - 2 : f(x(tick))) +
        '" y="' +
        (height - 7) +
        '" text-anchor="' +
        (j === labels ? "end" : j === 0 ? "start" : "middle") +
        '">' +
        mmss(tick * STEP) +
        "</text>",
    );
  }
  let start = -1;
  for (let i = 0; i <= count; i++) {
    const issue =
      i < count && (result.a.rows[i].missing || result.b.rows[i].missing);
    if (issue && start < 0) start = i;
    if (!issue && start >= 0) {
      svg.push(
        '<rect x="' +
          f(x(start)) +
          '" y="13" width="' +
          Math.max(0.7, f(x(i) - x(start))) +
          '" height="' +
          (base - 13) +
          '" fill="#fce3c9" opacity=".68"/>',
      );
      start = -1;
    }
  }
  for (const index of [2, 0, 1]) {
    const series = values[index];
    if (!series) continue;
    let path = "M" + f(x(0)) + " " + f(y(series[0]));
    for (let i = 1; i < count; i++)
      if (series[i] !== series[i - 1])
        path += "H" + f(x(i)) + "V" + f(y(series[i]));
    path += "H" + right;
    svg.push(
      '<path class="line ' +
        ["a", "b", "traffic"][index] +
        '" d="' +
        path +
        '"/>',
    );
  }
  svg.push('<g id="cursor"></g></svg>');
  $("chart").innerHTML = svg.join("");
  $("instant").max = count - 1;
  drawPoint(cursor);
}
function drawPoint(value) {
  if (!result || !geometry) return;
  cursor = Math.max(0, Math.min(current.demand.length - 1, value));
  const { x, y, height } = geometry;
  const tx = x(cursor + 0.5);
  const time = mmss(cursor * STEP);
  $("instant").value = cursor;
  $("clock").textContent = time;
  $("instant").setAttribute(
    "aria-valuetext",
    time + " · 수요 " + current.demand[cursor] + "m",
  );
  $("earlier").disabled = cursor === 0;
  $("later").disabled = cursor === current.demand.length - 1;
  const dots = ["a", "b"]
    .map(
      (key, i) =>
        '<circle cx="' +
        tx +
        '" cy="' +
        y(plotValue(key, cursor)) +
        '" r="' +
        (5.5 - i) +
        '" fill="' +
        (i ? "#5642c0" : "#1863aa") +
        '" stroke="white" stroke-width="2"/>',
    )
    .join("");
  $("cursor").innerHTML =
    '<path class="cursor" d="M' + tx + " 10V" + (height - 31) + '"/>' + dots;
  const cells = (desc, v) =>
    "<div><small>" + desc + "</small><b>" + v + "</b></div>";
  $("point").innerHTML =
    '<div class="point-head"><b>' +
    time +
    " · 수요 " +
    fmt(current.demand[cursor]) +
    "m</b><span>다음 결정은 " +
    mmss((cursor + 1) * STEP) +
    "에 반영</span></div>" +
    ["a", "b"]
      .map((k) => {
        const row = result[k].rows[cursor];
        return (
          '<div class="point-line ' +
          k +
          '"><span class="point-role"><b>' +
          k.toUpperCase() +
          "</b>" +
          (k === "a" ? "기준" : "비교") +
          "</span>" +
          cells("준비 / 목표", row.ready + " / " + row.current) +
          cells("처리 상한", fmt(row.capacity) + "m") +
          cells("다음 목표", row.next + "개") +
          '<span class="flag ' +
          (row.missing ? "warn" : "") +
          '">' +
          row.reason +
          (row.missing ? " · " + fmt(row.missing) + "m 부족" : "") +
          "</span></div>"
        );
      })
      .join("");
}
function renderTable() {
  if (!result) return;
  const selected = result.a.rows
    .map((r, i) => ({ a: r, b: result.b.rows[i], index: i }))
    .filter(
      ({ a, b }) =>
        !$("changes").checked ||
        a.current !== a.next ||
        b.current !== b.next ||
        a.missing ||
        b.missing,
    );
  const total = selected.length;
  const start = tablePage * pointsPerPage;
  const slice = selected.slice(start, start + pointsPerPage);
  const cells = (r, k) =>
    '<td class="' +
    k +
    '">' +
    r.current +
    " → " +
    r.next +
    '</td><td class="' +
    (r.missing ? "warn" : "") +
    '">' +
    (r.missing ? fmt(r.missing) + "m" : "—") +
    "</td>";
  $("table").innerHTML =
    "<table><thead><tr>" +
    ["시점", "수요", "A 목표", "A 부족", "B 목표", "B 부족"]
      .map((t) => '<th scope="col">' + t + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    (slice
      .map(
        (r) =>
          '<tr><td><button data-time="' +
          r.index +
          '">' +
          mmss(r.a.second) +
          "</button></td><td>" +
          fmt(r.a.demand) +
          "m</td>" +
          cells(r.a, "a") +
          cells(r.b, "b") +
          "</tr>",
      )
      .join("") ||
      '<tr><td class="blank" colspan="6">변경 또는 부족 시점이 없습니다.</td></tr>') +
    "</tbody></table>";
  $("table")
    .querySelectorAll("button")
    .forEach(
      (el) =>
        (el.onclick = () => {
          drawPoint(Number(el.dataset.time));
          $("instant").focus({ preventScroll: true });
          $("chart").scrollIntoView({ block: "center" });
        }),
    );
  $("pages").textContent =
    (total ? fmt(start + 1) + "–" + fmt(start + slice.length) : "0") +
    " / " +
    fmt(total) +
    "시점";
  $("previous").disabled = tablePage === 0;
  $("next").disabled = start + slice.length >= total;
}
function printSummary() {
  $("print-summary").innerHTML =
    "<h2>비교 조건</h2><p>" +
    h(current.label) +
    " · " +
    (current.preset === "custom" ? "불러온 시계열" : "가상 수요") +
    " · " +
    seconds(current.demand.length * STEP) +
    " · 15초 간격 · 준비 시간 " +
    seconds(current.startup) +
    "</p>" +
    "<table><thead><tr><th>안</th>" +
    Object.values(FIELDS)
      .map(([title]) => "<th>" + title + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    ["a", "b"]
      .map(
        (k) =>
          "<tr><td>" +
          k.toUpperCase() +
          "</td>" +
          Object.entries(FIELDS)
            .map(
              ([name, field]) => "<td>" + current[k][name] + field[4] + "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>" +
    "<p>설정에 따른 CPU 요청량을 비교합니다. 준비된 복제본의 CPU 상한을 총 수요가 넘는 구간을 부족 시간으로 셉니다. 실제 부하나 비용을 보장하지 않는 단순화된 모델입니다.</p>";
}
function resolve(next, cursorAtPeak = false) {
  current = scenario(next);
  if (cursorAtPeak)
    cursor = current.demand.indexOf(Math.max(...current.demand));
  fill();
  calculate();
}
function edit(next, message) {
  const previous = current;
  resolve(next);
  undo = previous;
  changed = true;
  dialog.close();
  toast(message);
  $("undo").hidden = false;
  if (mobile.matches) {
    editor(false);
    $("results").scrollIntoView({ block: "start" });
  }
}
function findOption() {
  if (!result) return;
  const best = optimize(current);
  const values = [
    ...["min", "target", "window"].map((key) => [
      FIELDS[key][0],
      current.b[key] + FIELDS[key][4],
      best.policy[key] + FIELDS[key][4],
    ]),
    [
      "부족 시간",
      seconds(result.b.summary.shortage),
      seconds(best.summary.shortage),
    ],
    [
      "요청 CPU",
      fmt(requestMinutes(result.b.summary), 4) + " 코어·분",
      fmt(requestMinutes(best.summary), 4) + " 코어·분",
    ],
    ["변경 횟수", result.b.summary.changes + "회", best.summary.changes + "회"],
  ];
  const identical = JSON.stringify(best.policy) === JSON.stringify(current.b);
  modal(
    "요청량 후보 비교",
    '<div class="result-head ' +
      (!best.fits ? "warn" : "") +
      '"><h3>' +
      (best.fits
        ? identical
          ? "현재 B가 우선 후보입니다."
          : "조건을 만족한 최소 요청량 후보"
        : "부족 시간 조건을 충족한 후보가 없습니다.") +
      "</h3>" +
      "<p>" +
      best.tried +
      "개 중 " +
      best.eligible +
      "개가 부족 시간 " +
      seconds(current.budget) +
      " 이하입니다. " +
      (best.fits
        ? "부족 시간이 같더라도 지연과 안정성은 달라질 수 있습니다."
        : "부족 시간이 가장 짧은 후보를 먼저 보여 드립니다. 최대 복제본이나 CPU 상한도 확인하세요.") +
      "</p></div>" +
      '<div class="choice"><span>항목</span><span>현재 B → 후보</span></div>' +
      values
        .map(
          ([name, v, next]) =>
            '<div class="choice"><span>' +
            name +
            "</span><span>" +
            v +
            "</span><span>→</span><b>" +
            next +
            "</b></div>",
        )
        .join("") +
      "<h3>고정한 항목</h3><p>상한과 요청 CPU, 최대 복제본, 한 번의 증감 제한은 유지합니다. 정해진 후보 집합과 입력 수요에 대한 비교입니다. 안정화가 짧으면 잦은 증감이 생길 수 있습니다.</p>" +
      '<div class="buttons"><button id="keep">현재 유지</button>' +
      (identical ? "" : '<button class="primary" id="use">B에 반영</button>') +
      "</div>",
  );
  $("keep").onclick = () => dialog.close();
  if ($("use"))
    $("use").onclick = () =>
      edit({ ...current, b: best.policy }, "후보 값을 B에 반영했습니다.");
}
function openDialog() {
  modal(
    "수요 또는 비교 파일 가져오기",
    "<p>UTF-8 CSV 또는 이전에 저장한 비교 JSON을 선택하세요. 파일은 이 탭에서만 읽습니다. 최대 1 MiB입니다.</p>" +
      '<label class="file-pick"><input type="file" id="file" aria-label="CSV 또는 JSON 선택" accept=".csv,.json,text/csv,application/json"></label>' +
      "<h3>수요 CSV</h3><p>첫 열은 0초부터 15초 간격의 정수, 둘째 열은 모든 복제본에 걸친 총 CPU 수요(m)입니다. 시점은 4~5,760개까지 지원합니다.</p>" +
      "<pre>second,demand_mcpu\n0,80\n15,125\n30,400\n45,215</pre>" +
      "<p>관측된 CPU 사용량은 상한에 막힌 수요를 반영하지 못할 수 있습니다. 한 장비의 비율을 그대로 넣지 마세요.</p>" +
      "<h3>비교 JSON</h3><p>두 정책, 가상 또는 입력 수요, 준비 시간과 허용 시간까지 바꿉니다. 적용 전에는 원래 화면을 유지합니다.</p>" +
      '<div class="buttons"><button id="example">예시 CSV 받기</button><button id="load" class="primary">읽고 검토</button></div>',
  );
  $("example").onclick = () =>
    download("demand-example.csv", demandCsv(example("lunch")), "text/csv");
  $("load").onclick = async () => {
    const file = $("file").files[0];
    try {
      ensure(file, "파일을 먼저 선택하세요.");
      ensure(file.size <= MAX_BYTES, "1 MiB 이하 파일만 읽을 수 있습니다.");
      ensure(
        /\.(csv|json)$/i.test(file.name),
        "CSV 또는 JSON 파일을 선택하세요.",
      );
      const content = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (!dialog.open || $("file")?.files[0] !== file) return;
      const csv = /\.csv$/i.test(file.name);
      const next = csv
        ? scenario({
            ...current,
            preset: "custom",
            label: "내 CSV",
            demand: fromCsv(content),
          })
        : scenario(JSON.parse(content));
      modal(
        "가져올 내용 확인",
        '<div class="result-head"><h3>' +
          h(next.label) +
          "</h3><p>" +
          seconds(next.demand.length * STEP) +
          " · " +
          fmt(next.demand.length) +
          "개 시점 · 최대 " +
          fmt(Math.max(...next.demand)) +
          "m</p></div><h3>변경 범위</h3><p>" +
          (csv
            ? "수요만 바꿉니다. 마지막으로 유효했던 A와 B 정책을 유지합니다."
            : "수요와 설정을 모두 바꿉니다. A는 " +
              next.a.min +
              "~" +
              next.a.max +
              "개, B는 " +
              next.b.min +
              "~" +
              next.b.max +
              "개이며 준비 시간은 " +
              seconds(next.startup) +
              "입니다.") +
          '</p><div class="buttons"><button id="cancel">취소</button><button id="confirm" class="primary">가져오기 확정</button></div>',
      );
      $("cancel").onclick = () => dialog.close();
      $("confirm").onclick = () =>
        edit(next, "가져온 내용으로 다시 계산했습니다.");
    } catch (err) {
      if (!$("file")) return;
      $("issue").textContent =
        err instanceof SyntaxError
          ? "올바른 스케일노트 JSON인지 확인하세요."
          : err instanceof TypeError
            ? "UTF-8 인코딩을 확인하세요."
            : err.message;
      $("issue").focus();
    }
  };
}
function saveDialog() {
  if (!result) return;
  const items = [
    [
      "json",
      "note",
      "비교 파일 JSON",
      "A와 B 설정, 원본 수요가 포함됩니다. 다시 열어 편집할 수 있습니다.",
    ],
    [
      "csv",
      "table",
      "15초 단위 집계 CSV",
      "모든 시점의 CPU 수요와 처리량, 제안한 복제본 수, 제한 사유를 저장합니다.",
    ],
    [
      "yaml",
      "code",
      "비교안 B · Kubernetes YAML",
      "예시 앱 Deployment, 내부 Service, HPA를 한 파일로 받습니다.",
    ],
    [
      "print",
      "print",
      "보고서 인쇄",
      "선택한 그래프와 두 정책의 요약을 인쇄하거나 PDF로 저장합니다.",
    ],
  ];
  modal(
    "결과 저장",
    '<p>입력한 수요가 포함된 파일을 공유하기 전에 공개 범위를 확인하세요.</p><div class="block">' +
      items
        .map(
          ([id, shape, label, desc]) =>
            '<button class="file-option" id="out-' +
            id +
            '">' +
            icon(shape) +
            "<span>" +
            label +
            "<small>" +
            desc +
            "</small></span></button>",
        )
        .join("") +
      '</div><p class="minor">YAML에는 실행 예시 이미지 <code>' +
      APP_IMAGE +
      "</code>를 사용합니다. 빌드한 이미지와 이름, 네임스페이스, 자원 한도를 검토하세요. 현재 화면은 적용 명령을 보내지 않습니다.</p>",
  );
  $("out-json").onclick = () => {
    download(
      "scale-note.json",
      JSON.stringify(current, null, 2) + "\n",
      "application/json",
    );
    changed = false;
  };
  $("out-csv").onclick = () =>
    download("scale-timeline.csv", resultCsv(current), "text/csv");
  $("out-yaml").onclick = () =>
    download("scale-note-b.yaml", fullYaml(current.b), "application/yaml");
  $("out-print").onclick = () => {
    dialog.close();
    requestAnimationFrame(() => window.print());
  };
}
function explain() {
  modal(
    "어떻게 계산하나요?",
    "<h3>15초마다 한 번씩</h3><p>최소 복제본이 준비된 상태로 시작합니다. 구간의 총 CPU 수요와 준비된 복제본의 CPU 상한 합계 중 작은 값을 처리량으로 봅니다. 초과한 CPU는 다음 구간으로 넘기지 않습니다.</p>" +
      "<h3>복제본 수 결정</h3><p>권고 수는 처리량을 (복제본당 요청량 × 목표 비율)로 나눠 올림합니다. 목표 근처 ±10%에서는 유지합니다. 준비 중에는 확장 판단에 새 복제본의 사용량을 0으로 반영하고 축소를 미룹니다.</p>" +
      "<p>한 번에 늘릴 수 있는 수는 확장 기준과 현재 복제본 수 중 큰 값입니다. 축소는 안정화 시간 동안의 최대 권고와 축소 한도로 제한합니다. 새 목표는 다음 15초 구간부터, 새 복제본은 그때부터 준비 시간이 지난 뒤 처리에 기여합니다.</p>" +
      "<h3>비교 지표</h3><ul><li>부족 시간은 수요가 준비된 CPU 상한 합계를 초과한 초 수입니다.</li><li>요청 CPU 총량은 목표 복제본 수 × CPU 요청(m) × 15초를 기간 내 합산한 뒤 60,000으로 나눈 코어·분입니다.</li><li>최대 복제본은 기간 안에 실제로 계산한 목표의 최댓값이고 규모 변경에는 마지막 시점의 다음 결정도 들어갑니다.</li></ul>" +
      "<h3>후보를 고르는 규칙</h3><p>B의 기존 값과 최소 수 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 80, 100 및 최대 수 안에서 가능한 값, 목표 40·50·55·60·65·70·75·80·85%, 안정화 0·60·120·300초를 조합합니다. 허용 시간을 넘지 않는 안 중 요청량, 부족 누적량, 변경 횟수 순으로 비교합니다. 모두 초과하면 부족 시간이 가장 짧은 안을 먼저 보여 줍니다.</p>" +
      "<h3>해석 범위</h3><p>CPU 요청과 상한은 서로 다릅니다. 실측 메트릭 지연, 개별 Pod 편차, 스케줄링 실패, CPU 외 병목과 청구액은 계산하지 않습니다. 초기 A의 200m 상한은 원래 실습에 없던 가정입니다. 실제 운영 환경의 응답 시간이나 가용성을 보장하지 않습니다.</p>" +
      '<p><a href="https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/" target="_blank" rel="noreferrer">Kubernetes 자동 확장 공식 문서 열기</a></p>',
  );
}
$("toggleSettings").onclick = () => editor($("editor").hidden);
mobile.addEventListener("change", () => editor(!mobile.matches || !result));
$("fields").addEventListener("input", () => {
  changed = true;
  calculate();
});
$("trace").onchange = () => {
  const preset = $("trace").value;
  const src =
    preset === "custom"
      ? custom
      : { label: PRESETS[preset], demand: example(preset) };
  current = { ...current, preset, ...src };
  cursor = current.demand.indexOf(Math.max(...current.demand));
  changed = true;
  calculate();
};
$("delay").onchange = $("budget").onchange = () => {
  changed = true;
  calculate();
};
$("instant").oninput = (e) => drawPoint(e.target.valueAsNumber);
$("earlier").onclick = () => drawPoint(cursor - 1);
$("later").onclick = () => drawPoint(cursor + 1);
$("chart").addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" || e.buttons === 1) pointFromEvent(e);
});
$("chart").onclick = pointFromEvent;
function pointFromEvent(event) {
  if (!geometry || !result) return;
  const rect = $("chart").querySelector("svg").getBoundingClientRect();
  const ratio =
    (((event.clientX - rect.left) * geometry.width) / rect.width -
      geometry.left) /
    (geometry.right - geometry.left);
  drawPoint(Math.floor(ratio * current.demand.length));
}
document.querySelectorAll("[data-mode]").forEach(
  (btn) =>
    (btn.onclick = () => {
      mode = btn.dataset.mode;
      document
        .querySelectorAll("[data-mode]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      chart();
    }),
);
$("changes").onchange = () => {
  tablePage = 0;
  renderTable();
};
$("previous").onclick = () => {
  tablePage--;
  renderTable();
};
$("next").onclick = () => {
  tablePage++;
  renderTable();
};
$("open").onclick = openDialog;
$("sample").onclick = () =>
  download("scale-demand.csv", demandCsv(current.demand), "text/csv");
$("export").onclick = saveDialog;
$("find").onclick = findOption;
$("explain").onclick = explain;
$("close").onclick = () => dialog.close();
$("copy").onclick = () =>
  edit({ ...current, b: current.a }, "A 설정을 B로 복사했습니다.");
$("swap").onclick = () =>
  edit(
    { ...current, b: current.a, a: current.b },
    "두 정책을 서로 바꿨습니다.",
  );
$("reset").onclick = () => {
  modal(
    "정책 기본값 복원",
    '<p>시나리오 수요를 유지하고 두 정책과 준비 시간, 허용 시간을 기본값으로 되돌립니다.</p><div class="buttons"><button id="cancel">취소</button><button id="restore" class="primary">기본값으로</button></div>',
  );
  $("cancel").onclick = () => dialog.close();
  $("restore").onclick = () =>
    edit(
      { ...current, a: BASE, b: OPTION, startup: 30, budget: 30 },
      "기본 정책과 시간으로 되돌렸습니다.",
    );
};
$("undo").onclick = () => {
  if (undo) {
    resolve(undo);
    undo = null;
    $("undo").hidden = true;
    changed = true;
    toast("작업 전 설정으로 돌아갔습니다.");
  }
};
window.addEventListener("resize", () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(chart);
});
window.addEventListener("beforeprint", chart);
window.addEventListener("afterprint", () => requestAnimationFrame(chart));
window.addEventListener("beforeunload", (e) => {
  if (changed && current.preset === "custom") {
    e.preventDefault();
    e.returnValue = true;
  }
});
fieldHtml();
fill();
editor(!mobile.matches);
calculate();
