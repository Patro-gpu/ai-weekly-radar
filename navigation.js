const DETAIL_OVERLAY_MARKER = "realShiftDetailOverlay";


export function createDetailOverlayEntry(slug) {
  if (typeof slug !== "string" || slug.trim() === "") {
    throw new TypeError("detail slug is required");
  }
  return {
    state: { [DETAIL_OVERLAY_MARKER]: true, slug },
    url: `#item/${encodeURIComponent(slug)}`,
  };
}


export function decideDetailClose({ historyState, hash, pathname, search }) {
  const slug = historyState?.slug;
  const overlayHash = typeof slug === "string"
    ? `#item/${encodeURIComponent(slug)}`
    : null;
  if (historyState?.[DETAIL_OVERLAY_MARKER] === true && hash === overlayHash) {
    return { action: "back" };
  }
  return { action: "replace", url: `${pathname}${search}` };
}


export function canonicalShareUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.search = "";
  url.hash = "";
  return url.href;
}


export function bookmarkToggleDecision({ bookmarksOnly, bookmarked, mobile }) {
  const rerenderList = bookmarksOnly && !bookmarked;
  return {
    rerenderList,
    focusTarget: rerenderList
      ? (mobile ? "mobile-bookmarks" : "bookmark-filter")
      : null,
  };
}


export function mobileBookmarkState(enabled) {
  return {
    pressed: String(enabled),
    current: enabled ? "page" : null,
  };
}
