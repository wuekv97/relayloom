import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { type Deployment, discover } from "@relayloom/sdk";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { local } from "./local.js";

test("Base deployment preflight rejects excess fees and broadcasts only to a disposable local chain", async (t) => {
  const l = await local(baseSepolia.id);
  t.after(l.close);
  const cwd = mkdtempSync("/tmp/relayloom-deploy.");
  t.after(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, "contracts"));
  symlinkSync(resolve("../contracts/out"), join(cwd, "contracts/out"), "dir");
  const key = generatePrivateKey();
  const address = privateKeyToAccount(key).address;
  await l.dev.setBalance({ address, value: 10n ** 18n });
  const signer = join(cwd, "signer");
  const rpc = join(cwd, "provider");
  writeFileSync(signer, key, { mode: 0o600 });
  writeFileSync(rpc, "https://operator.invalid/private\n", { mode: 0o600 });
  const script = pathToFileURL(resolve("../scripts/deploy.ts")).href;
  // No external network and no inherited credentials. Test chain ID checks
  // and public/private URL handling without accepting HTTP in the real CLI.
  const runner = `
    const send = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      if (String(url) !== "https://operator.invalid/private") throw Error("Unexpected network request");
      return send(${JSON.stringify(l.d.rpc)}, {...init, redirect:"error"});
    };
    process.argv[2] = "base-sepolia";
    await import(${JSON.stringify(script)});
  `;
  const run = (limit: string) =>
    promisify(execFile)(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), "--input-type=module", "--eval", runner],
      {
        env: {
          PATH: process.env.PATH,
          HOME: cwd,
          TESTNET_DEPLOYER_KEY_FILE: signer,
          TESTNET_EXECUTOR: l.d.executor,
          DEPLOY_RPC_FILE: rpc,
          CONFIRM_TESTNET: "base-sepolia",
          DEPLOY_MAX_FEE_WEI: limit,
        },
        cwd,
        timeout: 30000,
      },
    );
  const nonce = () => l.client.getTransactionCount({ address });
  await assert.rejects(run("1"), /exceeds gas policy/);
  assert.equal(await nonce(), 0);
  const mining = setInterval(() => void l.dev.mine({ blocks: 1 }).catch(() => undefined), 300);
  t.after(() => clearInterval(mining));
  const result = await run("20000000000");
  assert.doesNotMatch(result.stdout + result.stderr, /operator\.invalid/);
  const manifest: Deployment = JSON.parse(
    readFileSync(join(cwd, "deployments/base-sepolia.json"), "utf8"),
  );
  assert.equal(manifest.rpc, baseSepolia.rpcUrls.default.http[0]);
  assert.equal(manifest.chainId, baseSepolia.id);
  assert.equal(manifest.owner, address);
  await discover(l.client, manifest);
  assert.equal(await nonce(), 2);
  await assert.rejects(run("20000000000"), /existing deployment manifest/);
  assert.equal(await nonce(), 2);
});
