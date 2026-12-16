import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
let out = "Third-party notices for the browser distribution and contracts\n";
for (const [location, record] of Object.entries(lock.packages)) {
  if (!location.startsWith("node_modules/") || record.dev || record.link) continue;
  const name = location.replace("node_modules/", "");
  if (/^(@redis|redis|pg|postgres|xtend|split2|typescript|@types|csstype)/.test(name)) continue;
  const file = readdirSync(location).find((f) => /^(license|licence|copying)(\.|$)/i.test(f));
  const notice = readFileSync(
    name === "@openzeppelin/contracts" ? "docs/OpenZeppelin-LICENSE.txt" : location + "/" + file,
    "utf8",
  );
  out += "\n" + name + " " + record.version + " · " + record.license + "\n" + notice.trim() + "\n";
}
writeFileSync("public/THIRD_PARTY.txt", out);
