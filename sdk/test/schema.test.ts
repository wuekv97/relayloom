import assert from "node:assert/strict";
import test from "node:test";
import { type Address, maxUint256, zeroAddress } from "viem";
import { createPermission, LoomError, permissionId, validatePermission } from "../src/index.js";

const owner: Address = "0x0000000000000000000000000000000000000001";
const loom: Address = "0x0000000000000000000000000000000000000002";
const token: Address = "0x0000000000000000000000000000000000000003";
const d = {
  owner,
  loom,
  token,
  executor: zeroAddress,
  chainId: 31338,
  rpc: "http://127.0.0.1:8546",
  fromBlock: 1,
};
const input = {
  owner,
  executor: zeroAddress,
  recipients: [owner],
  amounts: [10n],
  limit: 10n,
  minBalance: 0n,
  start: 100n,
  end: 200n,
  interval: 0n,
};
const p = createPermission(d, input);

test("rejects invalid batches and impossible windows", () => {
  for (const change of [
    { token: loom },
    { owner: zeroAddress },
    { amounts: [] },
    { recipients: [loom] },
    { recipients: [zeroAddress] },
    { start: 0n },
    { end: 99n },
    { interval: -1n },
    { amounts: [0n] },
    { limit: 9n },
    { nonce: maxUint256 + 1n },
    { recipients: Array(17).fill(owner), amounts: Array(17).fill(1n), limit: 17n },
  ]) {
    assert.throws(() => validatePermission({ ...p, ...change }, loom, token), LoomError);
  }
  assert.throws(() => validatePermission(p, loom, token, 201n), LoomError);
  validatePermission(p, loom, token, 200n);
});

test("distinct digests bind domain, transfer and nonce", () => {
  const digest = permissionId(d.chainId, loom, p);
  assert.notEqual(digest, permissionId(1, loom, p));
  assert.notEqual(digest, permissionId(d.chainId, owner, p));
  assert.notEqual(digest, permissionId(d.chainId, loom, { ...p, amounts: [9n] }));
  assert.notEqual(digest, permissionId(d.chainId, loom, createPermission(d, input)));
});
