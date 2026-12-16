# Contributing

Start with [local setup](docs/local.md) and [the threat model](docs/threat-model.md). Use a disposable chain and independent branch. Keep scripts, examples and tests local by default. Never add keys, private endpoints, real user records or production assumptions.

1. State the invariant or user behavior being changed. For a bug, reproduce it first. Include the failure path.
2. Run `npm ci`, `npm run contracts`, `npm run build` and `npm run lint`. Regenerate typed contract bindings with `node scripts/abi.mjs` after a normal Forge build. Check the ABI diff, even when the change seems internal.
3. Exercise the relevant commands in [the CI workflow](.github/workflows/ci.yml). Keep the critical business logic at or above 95% measured branch coverage. Review missed behavior separately. Update docs, threat assumptions and measurements.
4. For a wallet flow, test success, denial, account change and interrupted submission. For a layout change, inspect keyboard navigation and 390, 1280, 1440 and 1920 px widths. See [design](docs/design.md) for reproduction.
5. Keep unrelated refactors out of a behavior change. Account for new dependencies and update the lockfile and attribution. Submit only code and assets that can be distributed under the indicated terms.

Use the [security process](SECURITY.md) for sensitive reports. Never publish exploit details in a public contribution.
