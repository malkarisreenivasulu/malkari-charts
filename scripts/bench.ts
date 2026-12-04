import { performance } from "node:perf_hooks";
import { calculateStudy, studyTypes } from "../src/index";
const bars = Array.from({ length: 20000 }, (_, i) => {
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
console.log(
  `Malkari Charts study-computation baseline | Node ${process.version} | ${process.platform}/${process.arch} | ${bars.length} synthetic bars`,
);
for (const type of studyTypes) {
  calculateStudy(bars.slice(0, 100), { type });
  const start = performance.now();
  const result = calculateStudy(bars, { type });
  const elapsed = performance.now() - start;
  console.log(
    `${type.padEnd(12)} ${elapsed.toFixed(2).padStart(9)} ms | ${result.plots.length} plots`,
  );
}
console.log(
  "Single-run local measurements; not a rendering or competitor benchmark.",
);
