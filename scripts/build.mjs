import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync as readPackage } from "node:fs";
const version = JSON.parse(readPackage("package.json", "utf8")).version;
mkdirSync("dist", { recursive: true });
for (const [format, outfile] of [
  ["esm", "dist/malkari-charts.js"],
  ["cjs", "dist/malkari-charts.cjs"],
  ["iife", "dist/malkari-charts.browser.js"],
])
  await build({
    entryPoints: ["src/index.ts"],
    bundle: true,
    format,
    outfile,
    globalName: format === "iife" ? "MalkariCharts" : undefined,
    target: "es2022",
    minify: true,
    sourcemap: false,
    legalComments: "inline",
    banner: {
      js: `/*! Malkari Charts v${version} | MIT | Sreenivasulu Malkari */`,
    },
  });
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc"], {
  stdio: "inherit",
});
// CommonJS consumers need CommonJS declaration identities under NodeNext.
const { readdirSync, readFileSync, writeFileSync } = await import("node:fs");
for (const name of readdirSync("dist").filter((name) =>
  name.endsWith(".d.ts"),
)) {
  writeFileSync(
    `dist/${name.replace(/\.d\.ts$/, ".d.cts")}`,
    readFileSync(`dist/${name}`, "utf8").replace(
      /(['"])\.\/([a-z]+)\.js\1/g,
      "$1./$2.cjs$1",
    ),
  );
}
