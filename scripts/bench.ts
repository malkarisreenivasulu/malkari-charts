import { performance } from "node:perf_hooks";
import { cpus } from "node:os";
import { mkdirSync, writeFileSync } from "node:fs";
import { calculateStudy, studyTypes, StudyCache } from "../src/index";
import type { StudyType, Candle } from "../src/index";
const bars: Candle[] = Array.from({ length: 20000 }, (_, i) => {
  const close = 100 + Math.sin(i / 40) * 5 + i * 0.001;
  return {
    time: 1700000000 + i * 300,
    open: close - 0.1,
    high: close + 0.5,
    low: close - 0.5,
    close,
    volume: 1000 + (i % 500),
  };
});
const report = {
  version: "0.2.0",
  node: process.version,
  platform: process.platform,
  architecture: process.arch,
  cpu: cpus()[0]?.model,
  bars: bars.length,
  studies: [] as { type: string; ms: number }[],
  incremental: {
    types: [] as string[],
    iterations: 200,
    referenceMs: 0,
    cachedMs: 0,
    speedup: 0,
  },
  notes: [
    "Local synthetic Node study-computation measurements. Not browser FPS or competitor benchmarks.",
    "Incremental workload replaces the forming tail. History eviction and unsupported studies use full recalculation.",
  ],
};
console.log(
  `Malkari Charts | ${report.node} | ${report.platform}/${report.architecture} | ${bars.length} synthetic bars`,
);
for (const type of studyTypes) {
  calculateStudy(bars.slice(0, 100), { type });
  const start = performance.now();
  calculateStudy(bars, { type });
  const elapsed = performance.now() - start;
  report.studies.push({ type, ms: Number(elapsed.toFixed(3)) });
  console.log(`${type.padEnd(12)} ${elapsed.toFixed(2).padStart(9)} ms`);
}
const core: StudyType[] = [
  "ema",
  "rsi",
  "atr",
  "adx",
  "macd",
  "supertrend",
  "vwap",
  "obv",
];
report.incremental.types = core;
const iterations = report.incremental.iterations,
  original = { ...bars.at(-1)! };
const replace = (i: number) => {
  bars[bars.length - 1] = {
    ...original,
    close: original.close + Math.sin(i) * 0.05,
  };
};
let start = performance.now();
for (let i = 0; i < iterations; i++) {
  replace(i);
  for (const type of core) calculateStudy(bars, { id: type, type });
}
report.incremental.referenceMs = performance.now() - start;
bars[bars.length - 1] = original;
const cache = new StudyCache();
for (const type of core) cache.sync(bars, { id: type, type });
start = performance.now();
for (let i = 0; i < iterations; i++) {
  replace(i);
  for (const type of core) cache.sync(bars, { id: type, type });
}
report.incremental.cachedMs = performance.now() - start;
report.incremental.speedup =
  report.incremental.referenceMs / report.incremental.cachedMs;
console.log(
  `\n${iterations} tail replacements × ${core.length} studies: reference ${report.incremental.referenceMs.toFixed(1)} ms; cached ${report.incremental.cachedMs.toFixed(1)} ms; ${report.incremental.speedup.toFixed(1)}× in this local workload.`,
);
mkdirSync("docs/benchmarks", { recursive: true });
writeFileSync(
  "docs/benchmarks/node-local.json",
  JSON.stringify(report, null, 2) + "\n",
);
