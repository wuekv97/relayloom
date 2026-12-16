# Security policy

This is a local engineering review build for valueless test assets. It carries no guarantee of safety or service availability. Internal review and automated tools do not constitute a professional audit. See the [threat model](docs/threat-model.md) for asset boundaries, privileges, findings and response procedures.

## Report privately

Before publication, use the private channel through which the maintainer supplied this checkout. For a hosted repository, use the Security tab's private reporting feature if enabled. If there is no private reporting channel, request one from the maintainer without disclosing the issue. Avoid public issue trackers for sensitive reports. Do not send funds or probe other people's accounts.

Include the commit, component, impact, reproducible local steps and expected invariant. Use a disposable chain. Remove private keys, provider URLs, authorization signatures, signed transaction bytes, personal data and confidential logs. Never include a real wallet export. Report suspected key compromise separately through an authorized operator channel.

## Release handling

Record severity, impact, evidence, owner, mitigation and regression status. Preserve minimal private evidence, check adjacent paths and re-run affected gates before release. Never publish an unresolved critical or high issue as release-ready. The review series has no historical supported production versions.
