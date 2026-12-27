# Northloom reference architecture and e-commerce traffic tiers

## Summary

Canonical fictional e-commerce reference system defining three traffic tiers — LT (~500 PV/s), AT (~5,000 PV/s), and HT (~20,000 PV/s) — with a 0.2×–10× variance band and explicit per-page-view fan-out (1 HTML/SSR, 2–5 upstream RPCs, 10–20 JS/CSS assets, 20–50 images). Anchored against public retail reports from Shopify, Zalando, and Amazon checked on `2026-12-27`.

## Verified claims

| Claim | Source | Checked |
| --- | --- | --- |
| Shopify BFCM 2026: 3.6T edge requests, 13.1M req/s peak, 3.42 Tbps, 117 PB, 20.8T DB queries, 3.5T DB writes | https://www.shopify.com/news/bfcm-data-2026 | 2026-12-27 |
| Shopify BFCM 2024 peak: 284M edge rpm, 80M app rpm, 12 TB/min; 2025 rehearsal 200M rpm | https://shopify.engineering/bfcm-readiness-2025 | 2026-12-27 |
| Zalando Skipper ingress: up to 2M req/s, 500k–1M daily req/s, 80–90% service-to-service | https://engineering.zalando.com/posts/2025/02/scaling-beyond-limits-harnessing-route-server-for-a-stable-cluster.html | 2026-12-27 |
| Zalando Cyber Week 2019 peak: 7,200 orders/min | https://engineering.zalando.com/posts/2020/10/how-zalando-prepares-for-cyber-week.html | 2026-12-27 |
| Amazon Prime Day 2026: 2.1T+ CloudFront HTTP requests, 192M req/s DynamoDB peak, 2.1T req/min ElastiCache peak | https://aws.amazon.com/blogs/aws/all-the-numbers-amazon-prime-day-2026-powered-by-aws/ | 2026-12-27 |
