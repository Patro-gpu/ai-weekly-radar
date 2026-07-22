import {
  buildShareText,
  filterItems,
  findItemFromHash,
  validateLoadedFeed,
} from "./core.js";
import {
  bookmarkToggleDecision,
  canonicalShareUrl,
  createDetailOverlayEntry,
  decideDetailClose,
  mobileBookmarkState,
} from "./navigation.js";


const feedPolicy = document
  .querySelector('meta[name="feed-policy"]')
  ?.getAttribute("content");


const recommendationLabels = {
  adopt_now: "立即采用",
  test_this_week: "本周试用",
  watch: "继续观察",
  ignore: "不推荐",
};

const elements = {
  articleList: document.querySelector("#article-list"),
  bookmarkFilter: document.querySelector("#bookmark-filter"),
  categoryFilter: document.querySelector("#category-filter"),
  closeDialog: document.querySelector("#close-dialog"),
  connectionStatus: document.querySelector("#connection-status"),
  detailContent: document.querySelector("#detail-content"),
  detailDialog: document.querySelector("#detail-dialog"),
  editionDate: document.querySelector("#edition-date"),
  editionLabel: document.querySelector("#edition-label"),
  editionStage: document.querySelector("#edition-stage"),
  editionStatus: document.querySelector("#edition-status"),
  editionThesis: document.querySelector("#edition-thesis"),
  filterPanel: document.querySelector("#filters"),
  methodVersion: document.querySelector("#method-version"),
  mobileNav: document.querySelector(".mobile-bottom-nav"),
  mobileNavButtons: document.querySelectorAll("[data-mobile-nav]"),
  noiseList: document.querySelector("#noise-list"),
  previewNotice: document.querySelector("#preview-notice"),
  priorityRules: document.querySelector("#priority-rules"),
  qualityGates: document.querySelector("#quality-gates"),
  readerBookmark: document.querySelector("#reader-bookmark"),
  readerShare: document.querySelector("#reader-share"),
  resultSummary: document.querySelector("#result-summary"),
  searchInput: document.querySelector("#search-input"),
  shareEdition: document.querySelector("#share-edition"),
  toast: document.querySelector("#toast"),
};

const state = {
  feed: null,
  recommendation: "all",
  category: "all",
  query: "",
  bookmarksOnly: false,
  bookmarks: readBookmarks(),
};

let toastTimer;
let connectionTimer;
let detailOpener = null;


function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


function readBookmarks() {
  try {
    const saved = JSON.parse(localStorage.getItem("real-shift-bookmarks") ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}


function saveBookmarks() {
  try {
    localStorage.setItem("real-shift-bookmarks", JSON.stringify([...state.bookmarks]));
  } catch {
    showToast("浏览器未允许保存收藏");
  }
}


function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, 2400);
}


function showConnectionStatus(message, { persistent = false, duration = 3200 } = {}) {
  window.clearTimeout(connectionTimer);
  elements.connectionStatus.textContent = message;
  elements.connectionStatus.hidden = false;
  if (!persistent) {
    connectionTimer = window.setTimeout(() => {
      elements.connectionStatus.hidden = true;
    }, duration);
  }
}


function updateConnectionStatus() {
  if (navigator.onLine === false) {
    showConnectionStatus("当前离线，正在显示可用缓存", { persistent: true });
    return;
  }
  showConnectionStatus("已恢复联网");
}


async function registerServiceWorker() {
  const localHostnames = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const canUseSecureFeatures = window.isSecureContext
    || localHostnames.has(window.location.hostname);
  if (!("serviceWorker" in navigator) || !canUseSecureFeatures) return;
  try {
    await navigator.serviceWorker.register("./sw.js", { type: "module", scope: "./" });
  } catch {
    showConnectionStatus("离线功能暂不可用，在线阅读不受影响");
  }
}


function canonicalPageUrl() {
  return canonicalShareUrl(window.location.href);
}


async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.className = "clipboard-proxy";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("copy failed");
}


async function sharePayload(payload) {
  if (navigator.share) {
    try {
      await navigator.share(payload);
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  try {
    await copyText(`${payload.text}\n${payload.url}`);
    showToast("分享文字和链接已复制");
  } catch {
    showToast("复制失败，请从地址栏复制链接");
  }
}


function shareEntry(entry) {
  if (!entry) return;
  sharePayload(buildShareText(entry, canonicalPageUrl()));
}


function renderEdition() {
  const { edition } = state.feed;
  elements.editionLabel.textContent = edition.label;
  elements.editionDate.textContent = edition.date;
  elements.methodVersion.textContent = `v${edition.methodologyVersion}`;
  elements.editionStage.textContent = edition.stage;
  elements.editionThesis.textContent = edition.thesis;
  if (edition.status === "preview") {
    elements.editionStatus.textContent = "方法预览 · 不含外部新闻";
    elements.previewNotice.hidden = false;
  } else {
    elements.editionStatus.textContent = "已通过自动质量校验";
    elements.previewNotice.hidden = true;
  }
}


function renderCategories() {
  const categories = [...new Set(state.feed.items.map((entry) => entry.category))]
    .sort((left, right) => left.localeCompare(right, "zh-CN"));
  elements.categoryFilter.innerHTML = [
    '<option value="all">全部类型</option>',
    ...categories.map((category) => (
      `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
    )),
  ].join("");
}


function storyTemplate(entry, index) {
  const bookmarked = state.bookmarks.has(entry.id);
  const label = recommendationLabels[entry.recommendation] ?? entry.verdict;
  const translated = !entry.translation.sourceLanguage.toLocaleLowerCase().startsWith("zh");
  return `
    <article class="story-row" data-item-id="${escapeHtml(entry.id)}">
      <div class="story-rank" aria-label="排序 ${index + 1}">${String(index + 1).padStart(2, "0")}</div>
      <div>
        <div class="story-meta">
          <span class="recommendation ${escapeHtml(entry.recommendation)}">${escapeHtml(label)}</span>
          <span>${escapeHtml(entry.category)}</span>
          <span>见效 ${escapeHtml(entry.timeToValue)}</span>
          <span>${escapeHtml(entry.evidenceLevel)}</span>
          ${translated ? `<span>${escapeHtml(entry.translation.sourceLanguage.toUpperCase())} 原文 · 中文编译</span>` : ""}
        </div>
        <h3 class="story-title"><a href="#item/${encodeURIComponent(entry.slug)}" data-open="${escapeHtml(entry.slug)}">${escapeHtml(entry.title)}</a></h3>
        <p class="story-deck">${escapeHtml(entry.deck)}</p>
        <div class="story-footer">
          <div class="score-line" aria-label="优先级分数 ${entry.priorityScore} 分">
            <span>优先级</span>
            <progress class="score-track" value="${Math.max(0, Math.min(100, entry.priorityScore))}" max="100" aria-hidden="true"></progress>
            <strong>${entry.priorityScore}</strong>
          </div>
          <div class="story-actions">
            <button type="button" data-bookmark="${escapeHtml(entry.id)}" data-bookmark-kind="story" aria-pressed="${bookmarked}" aria-label="${bookmarked ? "取消收藏" : "收藏"}${escapeHtml(entry.title)}">${bookmarked ? "◆" : "◇"}</button>
            <button class="open-detail" type="button" data-open="${escapeHtml(entry.slug)}">查看怎么用 →</button>
          </div>
        </div>
      </div>
    </article>`;
}


function renderItems() {
  let visible = filterItems(state.feed.items, {
    recommendation: state.recommendation,
    category: state.category,
    query: state.query,
  });
  if (state.bookmarksOnly) {
    visible = visible.filter((entry) => state.bookmarks.has(entry.id));
  }

  elements.articleList.setAttribute("aria-busy", "false");
  elements.resultSummary.textContent = `显示 ${visible.length} 条，候选总数 ${state.feed.items.length} 条`;
  if (visible.length === 0) {
    elements.articleList.innerHTML = `
      <div class="empty-state">
        <h3>当前筛选下没有内容</h3>
        <p>可以清除关键词、切换优先级，或取消“只看收藏”。</p>
        <button class="reset-button" type="button" data-reset>清除筛选</button>
      </div>`;
    return;
  }
  elements.articleList.innerHTML = visible.map(storyTemplate).join("");
}


function renderNoise() {
  elements.noiseList.innerHTML = state.feed.noise.map((entry) => `
    <article class="noise-row">
      <h3>${escapeHtml(entry.title)}</h3>
      <p>${escapeHtml(entry.reason)}</p>
      <small>重新评估条件：${escapeHtml(entry.returnWhen)}</small>
    </article>`).join("");
}


function renderMethodology() {
  elements.qualityGates.innerHTML = state.feed.methodology.qualityGates
    .map((entry) => `<li>${escapeHtml(entry)}</li>`).join("");
  elements.priorityRules.innerHTML = state.feed.methodology.priorityRules
    .map((entry) => `<li>${escapeHtml(entry)}</li>`).join("");
}


function evidenceTemplate(evidence) {
  const label = evidence.url
    ? `<a href="${escapeHtml(evidence.url)}" target="_blank" rel="noreferrer">${escapeHtml(evidence.label)} ↗</a>`
    : `<strong>${escapeHtml(evidence.label)}</strong>`;
  return `<li>${label}<span>${escapeHtml(evidence.note)}</span></li>`;
}


function translationTemplate(entry) {
  if (entry.translation.sourceLanguage.toLocaleLowerCase().startsWith("zh")) return "";
  return `
    <section class="detail-section translation-note">
      <h3>中文编译说明</h3>
      <p class="original-title"><strong>原文标题</strong><span lang="${escapeHtml(entry.translation.sourceLanguage)}">${escapeHtml(entry.translation.originalTitle)}</span></p>
      <p>${escapeHtml(entry.translation.approach)}</p>
    </section>`;
}


function mediaTemplate(entry) {
  if (!entry.media.length) return "";
  return `
    <section class="detail-section">
      <h3>看图理解新用法</h3>
      <div class="explanation-media">
        ${entry.media.map((media) => `
          <figure>
            <a href="${escapeHtml(media.src)}" target="_blank" rel="noreferrer">
              <img src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}" loading="lazy" decoding="async">
            </a>
            <figcaption>
              <strong>${escapeHtml(media.caption)}</strong>
              <span><b>看图重点：</b>${escapeHtml(media.focus)}</span>
              <a href="${escapeHtml(media.sourceUrl)}" target="_blank" rel="noreferrer">查看原始出处 ↗</a>
            </figcaption>
          </figure>`).join("")}
      </div>
    </section>`;
}


function detailTemplate(entry) {
  const bookmarked = state.bookmarks.has(entry.id);
  return `
    <header class="detail-head">
      <span class="recommendation ${escapeHtml(entry.recommendation)}">${escapeHtml(recommendationLabels[entry.recommendation])}</span>
      <h2 id="detail-title">${escapeHtml(entry.title)}</h2>
      <p>${escapeHtml(entry.deck)}</p>
      <div class="detail-facts">
        <span>优先级 ${entry.priorityScore}/100</span>
        <span>见效 ${escapeHtml(entry.timeToValue)}</span>
        <span>证据 ${escapeHtml(entry.evidenceLevel)}</span>
        <span>验证 ${escapeHtml(entry.verifiedAt)}</span>
      </div>
    </header>
    <section class="detail-section">
      <h3>为什么现在值得处理</h3>
      <p>${escapeHtml(entry.whyNow)}</p>
    </section>
    ${translationTemplate(entry)}
    <section class="detail-section">
      <h3>工作方式怎么变</h3>
      <div class="workflow-map" aria-label="工作流变化">
        <div class="workflow-step"><small>BEFORE / 过去</small><p>${escapeHtml(entry.workflow.before)}</p></div>
        <div class="workflow-arrow" aria-hidden="true">→</div>
        <div class="workflow-step active"><small>SHIFT / 迁移</small><p>${escapeHtml(entry.workflow.transition)}</p></div>
        <div class="workflow-arrow" aria-hidden="true">→</div>
        <div class="workflow-step"><small>AFTER / 新方式</small><p>${escapeHtml(entry.workflow.after)}</p></div>
      </div>
    </section>
    ${mediaTemplate(entry)}
    <section class="detail-section">
      <h3>${escapeHtml(entry.experiment.duration)}工作流试验</h3>
      <ol class="experiment-list">${entry.experiment.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
      <div class="experiment-bounds">
        <div><strong>成功指标</strong><p>${escapeHtml(entry.experiment.successMetric)}</p></div>
        <div><strong>停止条件</strong><p>${escapeHtml(entry.experiment.stopCondition)}</p></div>
      </div>
    </section>
    <section class="detail-section">
      <h3>证据与来源</h3>
      <ul class="evidence-list">${entry.evidence.map(evidenceTemplate).join("")}</ul>
    </section>
    <section class="detail-section">
      <h3>局限与风险</h3>
      <ul class="limitation-list">${entry.limitations.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </section>
    <div class="detail-actions">
      <button class="primary-action" type="button" data-share-item="${escapeHtml(entry.id)}">分享这条变化</button>
      <button class="secondary-action" type="button" data-bookmark="${escapeHtml(entry.id)}" data-bookmark-kind="detail" aria-pressed="${bookmarked}" aria-label="${bookmarked ? "取消收藏" : "收藏"}${escapeHtml(entry.title)}">${bookmarked ? "取消收藏" : "收藏备用"}</button>
    </div>`;
}


function syncReaderToolbar(entry) {
  elements.readerShare.dataset.shareItem = entry.id;
  elements.readerBookmark.dataset.bookmark = entry.id;
  updateBookmarkControl(elements.readerBookmark, entry, state.bookmarks.has(entry.id));
}


function updateBookmarkControl(button, entry, bookmarked) {
  button.setAttribute("aria-pressed", String(bookmarked));
  if (button === elements.readerBookmark) {
    button.setAttribute("aria-label", bookmarked ? "取消收藏本文" : "收藏本文");
    button.textContent = bookmarked ? "已收藏" : "收藏";
    return;
  }
  button.setAttribute(
    "aria-label",
    `${bookmarked ? "取消收藏" : "收藏"}${entry.title}`,
  );
  if (button.dataset.bookmarkKind === "story") {
    button.textContent = bookmarked ? "◆" : "◇";
    return;
  }
  button.textContent = bookmarked ? "取消收藏" : "收藏备用";
}


function updateBookmarkControls(entry) {
  const bookmarked = state.bookmarks.has(entry.id);
  document.querySelectorAll("[data-bookmark]").forEach((button) => {
    if (button.dataset.bookmark === entry.id) {
      updateBookmarkControl(button, entry, bookmarked);
    }
  });
}


function syncDetailRoute() {
  if (!state.feed) return;
  const entry = findItemFromHash(state.feed.items, window.location.hash);
  if (!entry) {
    if (elements.detailDialog.open) {
      elements.detailDialog.close();
      delete elements.detailContent.dataset.itemId;
    }
    return;
  }
  if (elements.detailContent.dataset.itemId !== entry.id) {
    elements.detailContent.innerHTML = detailTemplate(entry);
    elements.detailContent.dataset.itemId = entry.id;
    elements.detailContent.scrollTop = 0;
  }
  syncReaderToolbar(entry);
  if (!elements.detailDialog.open) elements.detailDialog.showModal();
}


function openDetailOverlay(slug, opener) {
  const overlay = createDetailOverlayEntry(slug);
  detailOpener = opener;
  history.pushState(overlay.state, "", overlay.url);
  syncDetailRoute();
}


function requestDetailClose() {
  const decision = decideDetailClose({
    historyState: history.state,
    hash: window.location.hash,
    pathname: window.location.pathname,
    search: window.location.search,
  });
  if (decision.action === "back") {
    history.back();
    return;
  }
  history.replaceState(null, "", decision.url);
  syncDetailRoute();
}


function restoreDetailFocus() {
  const opener = detailOpener;
  detailOpener = null;
  if (opener?.isConnected) {
    window.requestAnimationFrame(() => opener.focus());
  }
}


function resetFilters() {
  state.recommendation = "all";
  state.category = "all";
  state.query = "";
  document.querySelectorAll("[data-recommendation]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.recommendation === "all"));
  });
  elements.categoryFilter.value = "all";
  elements.searchInput.value = "";
  setBookmarksOnly(false, { render: false });
  renderItems();
}


function setBookmarksOnly(enabled, { render = true } = {}) {
  state.bookmarksOnly = enabled;
  elements.bookmarkFilter.setAttribute("aria-pressed", String(enabled));
  const mobileButton = document.querySelector('[data-mobile-nav="bookmarks"]');
  const mobileState = mobileBookmarkState(enabled);
  mobileButton?.setAttribute("aria-pressed", mobileState.pressed);
  if (mobileState.current) setMobileNavCurrent("bookmarks");
  else mobileButton?.removeAttribute("aria-current");
  if (render && state.feed) renderItems();
}


function toggleBookmark(id) {
  const entry = state.feed?.items.find((item) => item.id === id);
  if (!entry) return;
  if (state.bookmarks.has(id)) state.bookmarks.delete(id);
  else state.bookmarks.add(id);
  saveBookmarks();
  updateBookmarkControls(entry);
  const decision = bookmarkToggleDecision({
    bookmarksOnly: state.bookmarksOnly,
    bookmarked: state.bookmarks.has(id),
    mobile: window.matchMedia?.("(max-width: 760px)").matches ?? false,
  });
  if (decision.rerenderList) {
    const stableTarget = decision.focusTarget === "mobile-bookmarks"
      ? document.querySelector('[data-mobile-nav="bookmarks"]')
      : elements.bookmarkFilter;
    renderItems();
    if (elements.detailDialog.open) {
      detailOpener = stableTarget;
    } else {
      stableTarget?.focus();
    }
  }
  showToast(state.bookmarks.has(id) ? "已收藏" : "已取消收藏");
}


function setMobileNavCurrent(action) {
  elements.mobileNavButtons.forEach((button) => {
    if (button.dataset.mobileNav === action) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}


function scrollToSection(selector) {
  document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
}


function handleMobileNavigation(action) {
  setMobileNavCurrent(action);
  switch (action) {
    case "weekly":
      scrollToSection("#weekly");
      break;
    case "filters":
      elements.filterPanel.scrollIntoView({ behavior: "smooth", block: "start" });
      window.requestAnimationFrame(() => elements.searchInput.focus());
      break;
    case "bookmarks":
      setBookmarksOnly(!state.bookmarksOnly);
      scrollToSection("#weekly");
      break;
    case "methodology":
      scrollToSection("#methodology");
      break;
    default:
      setMobileNavCurrent("weekly");
  }
}


async function loadFeed() {
  try {
    const response = await fetch("./data/feed.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const feed = await response.json();
    validateLoadedFeed(feed, feedPolicy);
    state.feed = feed;
    renderEdition();
    renderCategories();
    renderItems();
    renderNoise();
    renderMethodology();
    syncDetailRoute();
  } catch {
    elements.articleList.setAttribute("aria-busy", "false");
    elements.articleList.innerHTML = `
      <div class="error-state">
        <h3>本期内容没有通过加载校验</h3>
        <p>旧内容不会被错误覆盖。请检查发布日志或稍后重试。</p>
        <button class="retry-button" type="button" data-retry>重新加载</button>
      </div>`;
    elements.resultSummary.textContent = "加载失败";
    elements.editionStatus.textContent = "内容校验失败";
  }
}


document.querySelectorAll("[data-recommendation]").forEach((button) => {
  button.addEventListener("click", () => {
    state.recommendation = button.dataset.recommendation;
    document.querySelectorAll("[data-recommendation]").forEach((peer) => {
      peer.setAttribute("aria-pressed", String(peer === button));
    });
    renderItems();
  });
});

elements.categoryFilter.addEventListener("change", () => {
  state.category = elements.categoryFilter.value;
  renderItems();
});

elements.searchInput.addEventListener("input", () => {
  state.query = elements.searchInput.value;
  renderItems();
});

elements.bookmarkFilter.addEventListener("click", () => {
  setBookmarksOnly(!state.bookmarksOnly);
});

elements.articleList.addEventListener("click", (event) => {
  const bookmark = event.target.closest("[data-bookmark]");
  if (bookmark) {
    toggleBookmark(bookmark.dataset.bookmark);
    return;
  }
  const open = event.target.closest("[data-open]");
  if (open) {
    event.preventDefault();
    openDetailOverlay(open.dataset.open, open);
    return;
  }
  if (event.target.closest("[data-reset]")) resetFilters();
  if (event.target.closest("[data-retry]")) window.location.reload();
});

elements.detailContent.addEventListener("click", (event) => {
  const bookmark = event.target.closest("[data-bookmark]");
  if (bookmark) toggleBookmark(bookmark.dataset.bookmark);
  const share = event.target.closest("[data-share-item]");
  if (share) {
    const entry = state.feed.items.find((item) => item.id === share.dataset.shareItem);
    shareEntry(entry);
  }
});

elements.readerShare.addEventListener("click", () => {
  const entry = state.feed?.items.find((item) => item.id === elements.readerShare.dataset.shareItem);
  shareEntry(entry);
});

elements.readerBookmark.addEventListener("click", () => {
  const id = elements.readerBookmark.dataset.bookmark;
  if (id) toggleBookmark(id);
});

elements.mobileNav.addEventListener("click", (event) => {
  const button = event.target.closest("[data-mobile-nav]");
  if (button) handleMobileNavigation(button.dataset.mobileNav);
});

elements.closeDialog.addEventListener("click", requestDetailClose);
elements.detailDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  requestDetailClose();
});
elements.detailDialog.addEventListener("close", restoreDetailFocus);
window.addEventListener("popstate", syncDetailRoute);
window.addEventListener("hashchange", syncDetailRoute);

elements.shareEdition.addEventListener("click", () => {
  if (!state.feed) return;
  sharePayload({
    title: `${state.feed.edition.label}｜真变化`,
    text: `真变化 ${state.feed.edition.label}：${state.feed.edition.thesis}`,
    url: canonicalPageUrl(),
  });
});

window.addEventListener("offline", updateConnectionStatus);
window.addEventListener("online", updateConnectionStatus);
if (navigator.onLine === false) updateConnectionStatus();

loadFeed();
registerServiceWorker();
