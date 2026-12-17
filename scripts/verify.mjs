import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const cwd = new URL("../", import.meta.url);
const retiredBrandScan = spawnSync(
  "git",
  ["grep", "-I", "-n", "-i", "-E", "x[-_ ]?pimp", "--", "."],
  { cwd, encoding: "utf8" }
);
if (retiredBrandScan.status === 0) {
  throw new Error(
    `Retired brand reference found:\n${retiredBrandScan.stdout.trim()}`
  );
}
if (retiredBrandScan.error) throw retiredBrandScan.error;
if (retiredBrandScan.status !== 1) {
  throw new Error(
    `Could not scan for retired brand references:\n${retiredBrandScan.stderr.trim()}`
  );
}

function runNode(...args) {
  execFileSync(process.execPath, args, { cwd, stdio: "inherit" });
}

const scripts = readdirSync(new URL("scripts/", cwd))
  .filter((file) => file.endsWith(".mjs"))
  .sort();
for (const file of readdirSync(cwd)) {
  if (file.endsWith(".js")) runNode("--check", file);
}
for (const file of scripts) runNode("--check", `scripts/${file}`);

runNode("scripts/check.mjs");
for (const file of scripts) {
  if (file.startsWith("test-")) runNode(`scripts/${file}`);
}
console.log("x-zen verification passed.");
