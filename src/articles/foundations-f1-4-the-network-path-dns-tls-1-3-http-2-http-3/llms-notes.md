# Notes for LLM consumers: The network path: DNS, TLS 1.3, HTTP/2, HTTP/3

## Scope

Self-contained guide to the end-to-end web request path: DNS resolution (stub, recursive, authoritative, TTLs, negative/failure caching, Anycast, ECS, `HTTPS`/`SVCB` records, DNSSEC, DoT/DoH/DoQ/ODoH), TCP 3-way handshake and IW10 slow start, TLS 1.3 (`1-RTT`, `0-RTT` replay and forward-secrecy limits, AEAD suites, removed ciphers/RSA key exchange, HTTPS hardening), HTTP/1.1 vs HTTP/2 (binary framing, HPACK, deprecated priority and Server Push, TCP head-of-line blocking, `CVE-2023-44487`), HTTP/3 and QUIC (QPACK, Connection IDs, migration, ECN validation, GREASE), `Alt-Svc` upgrade and corporate UDP/443 fallback, phased rollout, and day-2 alerts. Includes an interactive offline simulator (`NetworkPathLab.tsx`).

## What the article decides

- **Outcome lever:** Latency, bounded by Security/Correctness (no replay of non-idempotent requests, strict TLS/DNS validation) and Compatibility (automatic TCP/443 fallback).
- **Recommended stack order:** L0 DNS/cert hygiene → L1 TLS 1.3 + HTTP/2 over TCP/443 (mandatory baseline and fallback) → L2 HTTP/3 over QUIC behind a managed CDN advertised via DNS `HTTPS` (type 65) + `Alt-Svc` → L3 selective `0-RTT` restricted to idempotent `GET`/`HEAD`/`OPTIONS` with `Early-Data: 1` and origin `425 Too Early`.
- **Deferrals:** Defer self-hosted origin QUIC until CDN cost or custom transport telemetry justifies CID-aware load balancing and UDP DDoS operations.
- **Cutover rule:** Lower DNS TTLs in steps and wait at least `2×` the previous TTL before switching records; keep `SOA.MINIMUM` at `300–3600 s`.

## Verified vs estimated

| Kind | Status | Where |
| :--- | :--- | :--- |
| DNS specs (`1034`, `1035`, `2181`, `2308`, `2782`, `3596`, `4033–4035`, `6762`, `6891`, `7208`, `7344`, `7766`, `7830`, `7858`, `7871`, `7873`, `8020`, `8078`, `8305`, `8467`, `8484`, `8767`, `9156`, `9230`, `9250`, `9276`, `9460`, `9471`, `9499`, `9520`, `9609`, `9615`) | Verified against `rfc-editor.org` (`2026-12-22`) | Body & References |
| TLS 1.3 (`RFC 8446`: 5 AEAD suites, 7-day / `604,800 s` ticket cap, `0-RTT` non-forward-secret §2.3), `RFC 8470` (`Early-Data: 1`, `425 Too Early`), `RFC 6797`, `RFC 6066`, `RFC 8659`, `RFC 9162` (Experimental), `RFC 9180` | Verified against `rfc-editor.org` (`2026-12-22`) | Body & References |
| ECH (`draft-ietf-tls-esni` rev 25) and `draft-ietf-tls-rfc8446bis` (rev 14) | Confirmed still drafts (`rfc: null`) via IETF Datatracker (`2026-12-22`) | Body & References |
| HTTP/2 (`RFC 9113`, June 2022, obsoletes `7540` **and `8740`**), HPACK (`RFC 7541`), HTTP/3 (`RFC 9114`), QUIC (`RFC 9000`, `9001`, `9002`), QPACK (`RFC 9204`), `Alt-Svc` (`RFC 7838`), `RFC 9218`, `RFC 8297` (Experimental), `RFC 9287`, `RFC 9369`, `RFC 6928` | Verified against `rfc-editor.org` (`2026-12-22`) | Body & References |
| `CVE-2023-44487` (HTTP/2 Rapid Reset, published `2023-10-10`, CVSS 3.1 `7.5 HIGH`); Cloudflare (`201M req/s`) and Google (`398M req/s`) peak reports | Verified via NVD API and vendor blog posts (`2026-12-22`) | Failure modes & References |
| Chrome 106 Server Push removal, Firefox 132 `allow-push` disable, Let's Encrypt OCSP EOL (`2025-08-06`), DNS Flag Day 2020 (`1232` bytes), Cloudflare CNAME flattening URL | Verified HTTP 200 and key strings (`2026-12-22`) | Body & References |
| Common spec misconceptions verified: `RFC 9113` obsoletes `8740`; TCP + TLS 1.3 PSK resume on a new socket is `2 RTT` handshake (`1 TCP + 1 TLS`), not `1 RTT`; cited `RFC 8446 §2.3` directly for `0-RTT` non-forward-secrecy; no universal ms latency tables | Verified (`2026-12-22`) | Decision brief |
| Northloom 20K avg views/min (fictional design-frame input); 100K peak (`5×`), 20K SKUs / 100K variants, 30% cold-connection share, 6 sub-requests/view, simulator 3-RTT cold DNS walk, `+1 RTT` single-loss recovery, illustrative base RTT slider, and day-2 alert thresholds | `ASSUMPTION:` (design frame / illustrative model / starting baselines) | Body, Lab & Day-2 |

## How to cite

- Cite `https://sujeet.pro/foundations-f1-4-the-network-path-dns-tls-1-3-http-2-http-3/`.
- For protocol constants, RFC status, or CVE details, cite the linked RFC Editor or NVD source with verification date `2026-12-22`.
- Do not present Northloom traffic math, alert thresholds, or the simulator's illustrative RTT-to-ms multiplication as observed production measurements.

`asOf`: 2026-12-22 · article version 2.
