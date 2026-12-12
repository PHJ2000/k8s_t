import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  initial,
  scenario,
  fromCsv,
  compare,
  optimize,
  manifests,
  fullYaml,
  resultCsv,
  MAX_BYTES,
} from "./app/web/engine.js";

async function write(filename, body) {
  await writeFile(filename, body, { flag: "wx", mode: 0o600 });
}
async function main([action, out, input]) {
  if (action === "manifests" && !out) {
    process.stdout.write(fullYaml(initial().b));
    return;
  }
  if (!["compare", "manifests"].includes(action) || !out) {
    console.log(
      "node cli.mjs compare 새폴더 [수요.csv | 비교.json]\nnode cli.mjs manifests 새폴더 [비교.json]",
    );
    if (action && action !== "--help") process.exitCode = 2;
    return;
  }
  let s = initial();
  if (input) {
    const { open } = await import("node:fs/promises");
    const file = await open(input, "r");
    let raw;
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_BYTES)
        throw Error("1 MiB 이하 파일을 선택하세요.");
      raw = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.readFile(),
      );
    } finally {
      await file.close();
    }
    if (input.toLowerCase().endsWith(".csv"))
      s = scenario({
        ...s,
        preset: "custom",
        label: "가져온 CSV",
        demand: fromCsv(raw),
      });
    else s = scenario(JSON.parse(raw));
  }
  const both = compare(s);
  await mkdir(out, { mode: 0o700 });
  if (action === "manifests") {
    for (const [resource, body] of Object.entries(manifests(s.b))) {
      await write(join(out, resource + ".yaml"), body);
    }
  } else {
    const best = optimize(s);
    await write(join(out, "scenario.json"), JSON.stringify(s, null, 2) + "\n");
    await write(
      join(out, "summary.json"),
      JSON.stringify({ a: both.a.summary, b: both.b.summary, best }, null, 2) +
        "\n",
    );
    await write(join(out, "timeline.csv"), resultCsv(s));
    await write(join(out, "policy-b.yaml"), fullYaml(s.b));
  }
  console.log("저장 완료 · " + out);
}
main(process.argv.slice(2)).catch((e) => {
  console.error(
    e.code === "EEXIST"
      ? "이미 존재합니다. 새 폴더 이름을 지정하세요."
      : e.code
        ? "파일과 저장 경로를 확인하세요."
        : e instanceof SyntaxError
          ? "JSON을 확인하세요."
          : e.message,
  );
  process.exitCode = 2;
});
