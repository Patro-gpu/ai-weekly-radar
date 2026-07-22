import { validateFeed, validatePublishedFeed } from "./core.js";


export const SHELL_CACHE_PREFIX = "true-shift-shell-";
export const FEED_CACHE_PREFIX = "true-shift-feed-lkg-";
export const SHELL_CACHE_NAME = "true-shift-shell-6421ccb9fad2599f9f042d799145eb5900cb05faefa49954fefa8ae2bfa3208b";
export const FEED_POLICY = "published";
export const FEED_CACHE_NAME = `${FEED_CACHE_PREFIX}${FEED_POLICY}-v1`;
export const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./core.js",
  "./navigation.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/mark.svg",
];

const MAX_FEED_BYTES = 512 * 1024;
const FEED_PATH = "/data/feed.json";
const CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const MULTIPLE_SLASH_PATTERN = /\/{2,}/u;
const CONTENT_LENGTH_PATTERN = /^(?:0|[1-9]\d*)$/u;
const PRIVATE_SEGMENTS = new Set(["runs", "reports", "admin", "api", "tests"]);
const PRIVATE_FILES = new Set([
  "publisher.mjs",
  "server.mjs",
  "package.json",
  "package-lock.json",
]);


function rawPathFromAbsoluteUrl(rawUrl, parsed) {
  const authorityStart = parsed.protocol.length + 2;
  const pathStart = rawUrl.indexOf("/", authorityStart);
  if (pathStart === -1) return "/";
  const queryStart = rawUrl.indexOf("?", pathStart);
  const hashStart = rawUrl.indexOf("#", pathStart);
  const endings = [queryStart, hashStart].filter((index) => index !== -1);
  const pathEnd = endings.length ? Math.min(...endings) : rawUrl.length;
  return rawUrl.slice(pathStart, pathEnd);
}


function isCanonicalPathname(pathname) {
  if (
    typeof pathname !== "string"
    || !pathname.startsWith("/")
    || CONTROL_PATTERN.test(pathname)
    || pathname.includes("%")
    || pathname.includes("\\")
    || MULTIPLE_SLASH_PATTERN.test(pathname)
  ) return false;
  const segments = pathname.split("/");
  return !segments.some((segment) => segment === "." || segment === "..");
}


function parseCanonicalAbsoluteUrl(rawValue) {
  if (
    typeof rawValue !== "string"
    || rawValue.trim() !== rawValue
    || CONTROL_PATTERN.test(rawValue)
  ) return null;
  let parsed;
  try {
    parsed = new URL(rawValue);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password || parsed.hash) return null;
  const rawPath = rawPathFromAbsoluteUrl(rawValue, parsed);
  if (!isCanonicalPathname(rawPath) || parsed.pathname !== rawPath) return null;
  return { parsed, pathname: rawPath };
}


export function resolveScopePathname(scopeValue, ownOrigin) {
  if (typeof scopeValue !== "string") throw new TypeError("invalid service-worker scope");
  let pathname;
  if (scopeValue.startsWith("/")) {
    pathname = scopeValue;
  } else {
    const result = parseCanonicalAbsoluteUrl(scopeValue);
    if (!result || result.parsed.origin !== ownOrigin || result.parsed.search) {
      throw new TypeError("invalid service-worker scope");
    }
    pathname = result.pathname;
  }
  if (!isCanonicalPathname(pathname) || !pathname.endsWith("/")) {
    throw new TypeError("invalid service-worker scope");
  }
  return pathname;
}


export function isPrivatePath(pathname) {
  if (!isCanonicalPathname(pathname)) return true;
  const segments = pathname.toLowerCase().split("/").filter(Boolean);
  return segments.some((segment) => (
    PRIVATE_SEGMENTS.has(segment)
    || segment === ".env"
    || segment.startsWith(".env.")
    || PRIVATE_FILES.has(segment)
  ));
}


function inspectScopedRequest(request, policy) {
  if (!request || request.method !== "GET" || !policy) return null;
  const scopePathname = resolveScopePathname(policy.scopePathname, policy.ownOrigin);
  const result = parseCanonicalAbsoluteUrl(request.url);
  if (!result || result.parsed.origin !== policy.ownOrigin) return null;
  if (!result.pathname.startsWith(scopePathname)) return null;
  const suffix = result.pathname.slice(scopePathname.length);
  const relativePath = suffix ? `/${suffix}` : "/";
  if (isPrivatePath(relativePath)) return null;
  return { relativePath, scopePathname, url: result.parsed };
}


function canonicalFeedUrl(policy) {
  const scopePathname = resolveScopePathname(policy.scopePathname, policy.ownOrigin);
  return new URL(`.${FEED_PATH}`, `${policy.ownOrigin}${scopePathname}`).href;
}


export function isCanonicalFeedRequest(request, policy) {
  const inspected = inspectScopedRequest(request, policy);
  if (!inspected || inspected.relativePath !== FEED_PATH) return false;
  return inspected.url.search === "" && inspected.url.href === canonicalFeedUrl(policy);
}


export function shouldHandleRequest(request, policy) {
  const inspected = inspectScopedRequest(request, policy);
  if (!inspected) return false;
  if (inspected.relativePath === FEED_PATH) {
    return isCanonicalFeedRequest(request, policy);
  }
  return true;
}


function unavailableFeedResponse() {
  return new Response('{"error":"feed_unavailable"}\n', {
    status: 502,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}


function validateFeedForPolicy(feed, feedPolicy) {
  if (feedPolicy === "preview") return validateFeed(feed);
  if (feedPolicy === "published") return validatePublishedFeed(feed);
  throw new Error("invalid built feed policy");
}


export function feedCacheNameForPolicy(feedPolicy) {
  if (feedPolicy !== "published" && feedPolicy !== "preview") {
    throw new Error("invalid feed cache policy");
  }
  return `${FEED_CACHE_PREFIX}${feedPolicy}-v1`;
}


export async function deleteStaleShellCaches(cacheStorage) {
  const cacheNames = await cacheStorage.keys();
  const staleShellCaches = cacheNames.filter((cacheName) => (
    cacheName.startsWith(SHELL_CACHE_PREFIX) && cacheName !== SHELL_CACHE_NAME
  ));
  await Promise.all(staleShellCaches.map((cacheName) => cacheStorage.delete(cacheName)));
  return staleShellCaches;
}


async function responseContainsValidFeed(response, canonicalUrl, feedPolicy) {
  if (!response?.ok || response.redirected || response.url !== canonicalUrl) return false;
  const contentType = response.headers.get("Content-Type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") return false;
  const contentLength = response.headers.get("Content-Length");
  if (contentLength !== null) {
    const normalizedLength = contentLength.trim();
    if (
      !CONTENT_LENGTH_PATTERN.test(normalizedLength)
      || Number(normalizedLength) > MAX_FEED_BYTES
    ) return false;
  }
  let bytes;
  try {
    bytes = new Uint8Array(await response.clone().arrayBuffer());
  } catch {
    return false;
  }
  if (bytes.byteLength > MAX_FEED_BYTES) return false;
  let feed;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    feed = JSON.parse(text);
    validateFeedForPolicy(feed, feedPolicy);
  } catch {
    return false;
  }
  return true;
}


async function lastKnownGood(cache, canonicalRequest, canonicalUrl, feedPolicy) {
  let cached;
  try {
    cached = await cache.match(canonicalRequest);
  } catch {
    return null;
  }
  if (!cached) return null;
  return await responseContainsValidFeed(cached, canonicalUrl, feedPolicy) ? cached : null;
}


export async function fetchFeedNetworkFirst(request, options = {}) {
  const policy = {
    feedPolicy: options.feedPolicy ?? FEED_POLICY,
    ownOrigin: options.ownOrigin
      ?? (typeof self === "undefined" ? "" : self.location.origin),
    scopePathname: options.scopePathname
      ?? (typeof self === "undefined" ? "/" : self.registration.scope),
  };
  if (!isCanonicalFeedRequest(request, policy)) return unavailableFeedResponse();
  let feedCacheName;
  try {
    feedCacheName = feedCacheNameForPolicy(policy.feedPolicy);
  } catch {
    return unavailableFeedResponse();
  }
  const canonicalUrl = canonicalFeedUrl(policy);
  const canonicalRequest = new Request(canonicalUrl, {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const cacheStorage = options.cacheStorage ?? caches;
  const fetcher = options.fetcher ?? fetch;
  let response;
  try {
    response = await fetcher(canonicalRequest);
  } catch {
    response = null;
  }
  if (response && await responseContainsValidFeed(response, canonicalUrl, policy.feedPolicy)) {
    try {
      const cache = await cacheStorage.open(feedCacheName);
      await cache.put(canonicalRequest, response.clone());
    } catch {
      return response;
    }
    return response;
  }
  let cache;
  try {
    cache = await cacheStorage.open(feedCacheName);
  } catch {
    return unavailableFeedResponse();
  }
  const cached = await lastKnownGood(cache, canonicalRequest, canonicalUrl, policy.feedPolicy);
  return cached ?? unavailableFeedResponse();
}


async function fetchNavigation(request, canonicalIndexRequest, cacheStorage, fetcher = fetch) {
  try {
    return await fetcher(request);
  } catch {
    try {
      const cache = await cacheStorage.open(SHELL_CACHE_NAME);
      const cached = await cache.match(canonicalIndexRequest);
      if (cached) return cached;
    } catch {
      throw new TypeError("navigation unavailable");
    }
    throw new TypeError("navigation unavailable");
  }
}


export async function fetchShellAsset(request, cacheStorage, fetcher = fetch) {
  try {
    const cache = await cacheStorage.open(SHELL_CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
  } catch {
    return fetcher(request);
  }
  return fetcher(request);
}


const worker = typeof self === "undefined" ? null : self;
let workerPolicy = null;
if (worker) {
  try {
    workerPolicy = {
      ownOrigin: worker.location.origin,
      scopePathname: resolveScopePathname(worker.registration.scope, worker.location.origin),
    };
  } catch {
    workerPolicy = null;
  }
}

if (worker?.addEventListener && workerPolicy) {
  worker.addEventListener("install", (event) => {
    event.waitUntil(
      caches.open(SHELL_CACHE_NAME)
        .then((cache) => cache.addAll(SHELL_ASSETS))
        .then(() => worker.skipWaiting()),
    );
  });

  worker.addEventListener("activate", (event) => {
    event.waitUntil(
      deleteStaleShellCaches(caches)
        .then(() => worker.clients.claim()),
    );
  });

  worker.addEventListener("fetch", (event) => {
    if (!shouldHandleRequest(event.request, workerPolicy)) return;
    if (isCanonicalFeedRequest(event.request, workerPolicy)) {
      event.respondWith(fetchFeedNetworkFirst(event.request, workerPolicy));
      return;
    }
    if (event.request.mode === "navigate") {
      const indexUrl = new URL("./index.html", worker.registration.scope);
      event.respondWith(fetchNavigation(event.request, new Request(indexUrl), caches));
      return;
    }
    event.respondWith(fetchShellAsset(event.request, caches));
  });
}
