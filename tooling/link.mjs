import { existsSync, symlinkSync } from "node:fs";

// Some npm versions omit the .bin links for optional platform wrappers.
for (const name of ["forge", "anvil", "cast"]) {
  const path = "node_modules/.bin/" + name;
  if (!existsSync(path)) symlinkSync("../@foundry-rs/" + name + "/bin.mjs", path);
}
