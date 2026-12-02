A product page at /p/<name> was retired. Your SSR origin parses the path anyway, renders a PDP, and returns its own 404.

A redirection layer decides before the origin parses the path: 301 to a real equivalent, a rewrite (/p/* to /pdp/* with no client redirect), or a 410 when there is nothing to point to. This is not a URL shortener. It fronts one existing domain.

I wrote it up as six levels, each earned by a trigger: a middleware map, a rules DB with a compiler, edge evaluation, a pattern tier with query modes, a Bloom-filter long tail, and shadow-replay governance.

Three design calls:
- No regex. Exact, longest prefix, then segment patterns with named captures. ReDoS, an opaque edge compute limit and testability all point the same way.
- Query params are per rule: ignore, exact or subset matching, and forward-all by default so utm and gclid survive.
- A CloudFront Function runs on every request, cache hits included. At 100M page requests that is $10.00 before any KeyValueStore read: edge cost tracks total traffic, not redirects.

The Bloom filter for 300k retired PDPs is 0.36 MB but saves only ~$1.44/month. Its case is latency. Lambda@Edge faults become 5xx: give it its own behaviour.

https://sujeet.pro/design-url-redirection-service/

#SystemDesign #AWS
