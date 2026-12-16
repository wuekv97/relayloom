import { readFileSync, writeFileSync } from "node:fs";

const output = ["// Generated from forge artifacts by node scripts/abi.mjs."];
for (const [name, variable] of [
  ["Loom", "loomAbi"],
  ["DemoUSD", "tokenAbi"],
]) {
  const { abi } = JSON.parse(readFileSync(`contracts/out/${name}.sol/${name}.json`, "utf8"));
  output.push(`export const ${variable} = ${JSON.stringify(abi, null, 2)} as const`);
}
writeFileSync("sdk/src/abi.ts", output.join("\n") + "\n");
