import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const tar = JSON.parse(
  execFileSync(npm, ["pack", "--json"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  }),
)[0].filename;
const root = mkdtempSync(join(tmpdir(), "malkari-charts-consumer-"));
try {
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  execFileSync(
    npm,
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", resolve(tar)],
    { cwd: root, stdio: "inherit", shell: process.platform === "win32" },
  );
  writeFileSync(
    join(root, "smoke.mjs"),
    `import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {sma,version} from 'malkari-charts';const cjs=createRequire(import.meta.url)('malkari-charts');assert.deepEqual(sma([1,2,3],2),[null,1.5,2.5]);assert.equal(cjs.version,version);assert.equal(typeof cjs.createChart,'function');`,
  );
  execFileSync(process.execPath, ["smoke.mjs"], {
    cwd: root,
    stdio: "inherit",
  });
  writeFileSync(
    join(root, "check.ts"),
    `import {createChart,type Candle,type DataFeed} from 'malkari-charts';const c=createChart('#chart');const b:Candle={time:1,open:1,high:2,low:1,close:2};c.setData([b]);const f:DataFeed={history:async()=>[b]};void f;`,
  );
  execFileSync(
    process.execPath,
    [
      resolve("node_modules/typescript/bin/tsc"),
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      join(root, "check.ts"),
    ],
    { cwd: root, stdio: "inherit" },
  );
  writeFileSync(
    join(root, "check.cts"),
    `import charts = require('malkari-charts'); const b:charts.Candle={time:1,open:1,high:2,low:1,close:2}; charts.validateBar(b);`,
  );
  execFileSync(
    process.execPath,
    [
      resolve("node_modules/typescript/bin/tsc"),
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      join(root, "check.cts"),
    ],
    { cwd: root, stdio: "inherit" },
  );
  console.log(
    "Fresh packed consumer: ESM, CommonJS and TypeScript checks passed.",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(tar, { force: true });
}
