const CACHE_NAME = "tos-self-up-v37"; // Bump this for HTML/CSS/JS edits
const MEDIA_CACHE = "tos-media-v2";   // Only bump when you replace music.mp3 or holy.mp3

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./logo.png",
  "./icon-512.png",
  "./wallpaper.jpg",
  "./wallpaper2.jpg",
  "./wallpaper3.jpg",
  "./wallpaper4.jpg",
  "./wallpaper5.jpg",
  "./wallpaper6.jpg",
  "./wallpaper7.jpg",
  "./wallpaper8.jpg"
];

const MEDIA_ASSETS = [
  "./music.mp3",
  "./holy.mp3"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {}),
      caches.open(MEDIA_CACHE).then(async (mediaCache) => {
        for (const asset of MEDIA_ASSETS) {
          const exists = await mediaCache.match(asset, { ignoreSearch: true });
          if (!exists) {
            try {
              await mediaCache.add(asset);
            } catch (_) {}
          }
        }
      })
    ])
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE_NAME, MEDIA_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function serveCachedMedia(request, url) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(url.href, { ignoreSearch: true });
  const rangeHeader = request.headers.get("range");

  if (cached && rangeHeader) {
    const blob = await cached.blob();
    const total = blob.size;
    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (!match) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` }
      });
    }

    let start = match[1] ? parseInt(match[1], 10) : NaN;
    let end = match[2] ? parseInt(match[2], 10) : NaN;

    if (Number.isNaN(start) && !Number.isNaN(end)) {
      start = Math.max(0, total - end);
      end = total - 1;
    } else {
      if (Number.isNaN(start)) start = 0;
      if (Number.isNaN(end) || end >= total) end = total - 1;
    }

    if (start >= total || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` }
      });
    }

    const contentType = cached.headers.get("Content-Type") || "audio/mpeg";
    const chunk = blob.slice(start, end + 1, contentType);
    return new Response(chunk, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(chunk.size),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes"
      }
    });
  }

  if (cached) return cached;

  const networkRes = await fetch(request);
  if (!rangeHeader && networkRes.status === 200) {
    cache.put(url.href, networkRes.clone()).catch(() => {});
  }
  return networkRes;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (MEDIA_ASSETS.some((p) => url.pathname.endsWith(p.replace(/^\.\//, "/")))) {
    event.respondWith(serveCachedMedia(req, url));
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        return cached || new Response("Offline", { status: 503, statusText: "Offline" });
      })
  );
});