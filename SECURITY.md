# Security policy

## Supported versions

The project is a pre-1.0 developer preview. Only the current `main` branch and latest tagged developer preview receive security fixes.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability or privacy leak. Use GitHub's private security advisory flow after the repository is published. Until then, contact the repository owner through a private channel.

Include affected version/commit, impact, reproduction steps using synthetic data, and any suggested mitigation. Do not include real conversation text, cookies, tokens, private URLs, exact coordinates, or third-party personal data.

We prioritize:

1. extension permission or supply-chain compromise;
2. conversation/source-content, IP, or location disclosure;
3. arbitrary URL fetching or private-network access;
4. cross-site scripting from source/registry data;
5. observation poisoning that creates unsupported strong claims.

The threat model and known limitations are public in `docs/THREAT_MODEL.md` and `docs/SECURITY_BASELINE.md`.
