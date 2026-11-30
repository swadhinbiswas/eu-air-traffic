// Cloudflare Worker: edge cache + proxy for the EU air-traffic live snapshot.
//
// The collector runs on the VPS and serves /live/snapshot (~3 MB JSON).
// Polling that directly from every browser hammers the VPS. This Worker
// caches the snapshot at the edge for a short TTL and serves it with CORS,
// so the dashboard can point VITE_LIVE_URL at this Worker instead of the VPS.
//
// Deploy:  cd cloudflare/worker && npx wrangler deploy
// Then set VITE_LIVE_URL=https://<worker>.<subdomain>.workers.dev in Pages.

const ORIGIN = "https://airtraffic-eu.pages.dev";   // fallback; overridden by env.ORIGIN
const SNAPSHOT_PATH = "/live/snapshot";
const CACHE_TTL = 10; // seconds — fresh enough for a live map, light on origin

export default {
  async fetch(request, env, ctx) {
    const origin = (env && env.ORIGIN) || ORIGIN;
    const url = new URL(request.url);

    // Only proxy the snapshot endpoint.
    if (url.pathname !== SNAPSHOT_PATH) {
      // Pass through health/status if requested.
      if (url.pathname === "/health" || url.pathname === "/live/status") {
        return fetch(origin + url.pathname + url.search);
      }
      return new Response("Not found", { status: 404 });
    }

    const cache = caches.default;
    const cacheKey = new Request(origin + SNAPSHOT_PATH + url.search, { method: "GET" });

    // Try edge cache first.
    let resp = await cache.match(cacheKey);
    if (!resp) {
      const originResp = await fetch(origin + SNAPSHOT_PATH + url.search, {
        cf: { cacheTtl: CACHE_TTL, cacheEverything: true },
      });
      // Clone so we can store and return.
      const body = await originResp.arrayBuffer();
      resp = new Response(body, originResp);
      resp.headers.set("Cache-Control", `public, max-age=${CACHE_TTL}`);
      resp.headers.set("Access-Control-Allow-Origin", "*");
      ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    } else {
      // Ensure CORS on cached responses.
      const headers = new Headers(resp.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      resp = new Response(resp.body, { status: resp.status, headers });
    }

    return resp;
  },
};