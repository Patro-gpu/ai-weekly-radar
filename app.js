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

const categoryLabels = {
  "模型与工作流": "AI 工具",
  "编程自动化": "写代码",
  "研究与报告": "查资料",
  "教学": "教学",
  "代理基础设施": "AI 基础工具",
};

const plainLanguageCopy = Object.freeze({
  "gpt-5-6-workflow-upgrade": Object.freeze({
    title: "拿一个难任务，试试 GPT-5.6 能不能一次做完",
    deck: "选一件你以前做过的难事，让它重新做一遍。更快、没出错，再考虑以后常用。",
    whyNow: "它已经可以使用，而且写代码、查资料和整理文档都有提升。与其继续看评测，不如拿自己做过的任务重做一次，最容易看出有没有进步。",
    workflow: Object.freeze({
      before: "把难任务拆成很多小步骤，自己来回复制材料和结果。",
      transition: "把完整材料、要求和旧结果一次给它，让它从头做到尾。",
      after: "人只检查事实、来源和最后结果，确实更好再留下。",
    }),
    experiment: Object.freeze({
      duration: "60 分钟",
      steps: Object.freeze(["找一份自己以前完成过的难任务", "把材料和要求完整交给 GPT-5.6", "不要边做边提示，让它独立完成", "把新旧结果放在一起比较时间和错误"]),
      successMetric: "时间至少少三成，重要事实没有错，检查起来也不更费劲。",
      stopCondition: "编造来源、漏掉重要内容，或者检查时间比省下的时间还多。",
    }),
  }),
  "github-copilot-review-config": Object.freeze({
    title: "让 AI 先帮你找一遍代码问题",
    deck: "挑一个小改动，让 AI 和人各检查一次。它真的找到了人漏掉的问题，才算有用。",
    whyNow: "现在可以先在分支里试规则，不用改动正式项目。拿一个小改动做对照，成本低，也容易撤回。",
    workflow: Object.freeze({
      before: "代码改完后，全靠人一行一行检查。",
      transition: "先告诉 AI 三条本项目最在意的规则，让它检查一遍。",
      after: "人重点确认真正的问题，不再把时间花在明显的小错上。",
    }),
    experiment: Object.freeze({
      duration: "45 分钟",
      steps: Object.freeze(["找一个不大的代码改动", "先保存人工检查结果", "加入三条项目规则，让 AI 再查一次", "比较它找到的真问题和误报"]),
      successMetric: "至少找到一个人漏掉的真问题，而且误报不能比真问题更多。",
      stopCondition: "需要开放太多权限，或者人花在判断误报上的时间更多。",
    }),
  }),
  "gemini-notebook-cloud-computer": Object.freeze({
    title: "等你的 Gemini Notebook 能直接算数据",
    deck: "它可能把读资料、算表格、写报告放到一起，但你的账号还没开放，现在先别折腾。",
    whyNow: "方向很有用，但不是所有账号都能用。等你真的看到这个功能，再拿一份带表格的 PDF 试，不必提前迁移资料。",
    workflow: Object.freeze({
      before: "读 PDF、算表格、写报告要在几个软件之间来回搬。",
      transition: "让同一个 Notebook 读资料、计算并生成报告。",
      after: "人只核对数字和出处，少做重复复制。",
    }),
    experiment: Object.freeze({
      duration: "45 分钟",
      steps: Object.freeze(["等账号出现代码执行功能", "放入一份带表格的真实 PDF", "让它生成计算表和一页报告", "逐个核对数字和引用"]),
      successMetric: "所有数字和引用都找得到原处，并且少做一次以上跨软件搬运。",
      stopCondition: "账号不能用，或者生成结果无法编辑和核对。",
    }),
  }),
  "claude-for-teachers": Object.freeze({
    title: "等 Claude 教师版对更多地区开放",
    deck: "它想把备课、分层练习和课后反馈连起来，但目前只给美国认证教师使用。",
    whyNow: "它展示了一种更省事的备课方式，但你现在还用不了。先记住这个方向，不要为一个没开放的产品花时间。",
    workflow: Object.freeze({
      before: "备课、出分层练习和写课后反馈分开完成。",
      transition: "把课程要求和学生情况放在一起，让 AI 先出初稿。",
      after: "老师负责改难度、检查错误和真正讲课。",
    }),
    experiment: Object.freeze({
      duration: "60 分钟",
      steps: Object.freeze(["等地区和身份限制放开", "使用已经脱敏的学生情况和现有讲义", "生成一份提高版练习和课后反馈", "和自己做的版本比较难度与错误"]),
      successMetric: "难度合适、没有事实错误，整理时间至少少三成。",
      stopCondition: "学生资料保护不清楚，或者题目难度明显不合适。",
    }),
  }),
  "foundry-managed-memory": Object.freeze({
    title: "先别急着给 AI 装“长期记忆”",
    deck: "能记住偏好听起来很好，但记错了更麻烦。等它更稳定、也更容易删除时再试。",
    whyNow: "AI 如果能记住长期偏好，确实能少解释很多遍。但这项能力还在测试阶段，维护错记忆可能比重新说明更麻烦。",
    workflow: Object.freeze({
      before: "每次聊天都重新说明自己的习惯和背景。",
      transition: "只让 AI 记住少量稳定偏好，而且随时能改、能删。",
      after: "以后少重复说明，但仍要定期检查它有没有记错。",
    }),
    experiment: Object.freeze({
      duration: "两周",
      steps: Object.freeze(["等功能更稳定或有简单测试环境", "只保存三条不会经常变化的偏好", "记录它记错和人工纠正的次数", "比较省下的说明时间和维护时间"]),
      successMetric: "重复说明明显变少，而且错记忆没有增加返工。",
      stopCondition: "记错后难以修改，或者维护它比重新说明更花时间。",
    }),
  }),
});

const plainNoiseCopy = Object.freeze({
  "只有安全审查入口标签的更新": Object.freeze({
    title: "只换了个入口，没有证明更好用",
    reason: "没有可以亲手测试的设置，也没有看到结果变好。",
    returnWhen: "等它公开真实测试结果和可直接使用的设置。",
  }),
  "把仓库级活动量当成 ROI": Object.freeze({
    title: "评论变多，不等于工作变好了",
    reason: "评论和使用次数只能说明有人在用，不能说明错误更少或速度更快。",
    returnWhen: "等它能证明返工、错误或检查时间真的下降。",
  }),
  "把模型目录当成稳定基础设施": Object.freeze({
    title: "一个快下线的模型目录，不值得依赖",
    reason: "服务已经准备退出，现在接入只会增加迁移成本。",
    returnWhen: "等替代服务有清楚的稳定承诺和迁移办法。",
  }),
});

function presentEntry(entry) {
  const copy = plainLanguageCopy[entry.id];
  return copy ? { ...entry, ...copy } : entry;
}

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
  sharePayload(buildShareText(presentEntry(entry), canonicalPageUrl()));
}


function renderEdition() {
  const { edition } = state.feed;
  elements.editionLabel.textContent = edition.label;
  elements.editionDate.textContent = edition.date;
  elements.methodVersion.textContent = `v${edition.methodologyVersion}`;
  elements.editionStage.textContent = edition.id === "2026-07-20"
    ? "真正值得马上试的，其实不多"
    : edition.stage;
  elements.editionThesis.textContent = edition.id === "2026-07-20"
    ? "这周先试一次 GPT-5.6，再看看 AI 代码审查能不能少漏问题。其他新东西先等等。"
    : edition.thesis;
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
      `<option value="${escapeHtml(category)}">${escapeHtml(categoryLabels[category] ?? category)}</option>`
    )),
  ].join("");
}


function storyTemplate(entry, index) {
  entry = presentEntry(entry);
  const bookmarked = state.bookmarks.has(entry.id);
  const label = recommendationLabels[entry.recommendation] ?? entry.verdict;
  return `
    <article class="story-row" data-item-id="${escapeHtml(entry.id)}">
      <div class="story-rank" aria-label="排序 ${index + 1}">${String(index + 1).padStart(2, "0")}</div>
      <div>
        <div class="story-meta">
          <span class="recommendation ${escapeHtml(entry.recommendation)}">${escapeHtml(label)}</span>
          <span>${escapeHtml(categoryLabels[entry.category] ?? entry.category)}</span>
        </div>
        <h3 class="story-title"><a href="#item/${encodeURIComponent(entry.slug)}" data-open="${escapeHtml(entry.slug)}">${escapeHtml(entry.title)}</a></h3>
        <p class="story-deck">${escapeHtml(entry.deck)}</p>
        <div class="story-footer">
          <div class="story-actions">
            <button type="button" data-bookmark="${escapeHtml(entry.id)}" data-bookmark-kind="story" aria-pressed="${bookmarked}" aria-label="${bookmarked ? "取消收藏" : "收藏"}${escapeHtml(entry.title)}">${bookmarked ? "◆" : "◇"}</button>
            <button class="open-detail" type="button" data-open="${escapeHtml(entry.slug)}">怎么试 →</button>
          </div>
        </div>
      </div>
    </article>`;
}


function renderItems() {
  let visible = filterItems(state.feed.items.map(presentEntry), {
    recommendation: state.recommendation,
    category: state.category,
    query: state.query,
  });
  if (state.bookmarksOnly) {
    visible = visible.filter((entry) => state.bookmarks.has(entry.id));
  }

  elements.articleList.setAttribute("aria-busy", "false");
  elements.resultSummary.textContent = `当前显示 ${visible.length} 条`;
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
  elements.noiseList.innerHTML = state.feed.noise.map((entry) => {
    const copy = plainNoiseCopy[entry.title] ?? entry;
    return `
      <article class="noise-row">
        <h3>${escapeHtml(copy.title)}</h3>
        <p>${escapeHtml(copy.reason)}</p>
        <small>以后什么时候再看：${escapeHtml(copy.returnWhen)}</small>
      </article>`;
  }).join("");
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
      <h3>原文与编辑说明</h3>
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
  entry = presentEntry(entry);
  const bookmarked = state.bookmarks.has(entry.id);
  return `
    <header class="detail-head">
      <span class="recommendation ${escapeHtml(entry.recommendation)}">${escapeHtml(recommendationLabels[entry.recommendation])}</span>
      <h2 id="detail-title">${escapeHtml(entry.title)}</h2>
      <p>${escapeHtml(entry.deck)}</p>
      <div class="detail-facts">
        <span>推荐度 ${entry.priorityScore}/100</span>
        <span>试一次约 ${escapeHtml(entry.timeToValue)}</span>
        <span>资料可靠度：${escapeHtml(entry.evidenceLevel)}</span>
        <span>资料核对：${escapeHtml(entry.verifiedAt)}</span>
      </div>
    </header>
    <section class="detail-section">
      <h3>为什么值得看</h3>
      <p>${escapeHtml(entry.whyNow)}</p>
    </section>
    ${translationTemplate(entry)}
    <section class="detail-section">
      <h3>具体会怎么变</h3>
      <div class="workflow-map" aria-label="工作流变化">
        <div class="workflow-step"><small>以前怎么做</small><p>${escapeHtml(entry.workflow.before)}</p></div>
        <div class="workflow-arrow" aria-hidden="true">→</div>
        <div class="workflow-step active"><small>先这样试</small><p>${escapeHtml(entry.workflow.transition)}</p></div>
        <div class="workflow-arrow" aria-hidden="true">→</div>
        <div class="workflow-step"><small>有效以后</small><p>${escapeHtml(entry.workflow.after)}</p></div>
      </div>
    </section>
    ${mediaTemplate(entry)}
    <section class="detail-section">
      <h3>怎么试（${escapeHtml(entry.experiment.duration)}）</h3>
      <ol class="experiment-list">${entry.experiment.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
      <div class="experiment-bounds">
        <div><strong>什么算有效</strong><p>${escapeHtml(entry.experiment.successMetric)}</p></div>
        <div><strong>什么时候停</strong><p>${escapeHtml(entry.experiment.stopCondition)}</p></div>
      </div>
    </section>
    <section class="detail-section">
      <h3>我们凭什么这么说</h3>
      <ul class="evidence-list">${entry.evidence.map(evidenceTemplate).join("")}</ul>
    </section>
    <section class="detail-section">
      <h3>别忽略这些问题</h3>
      <ul class="limitation-list">${entry.limitations.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
    </section>
    <div class="detail-actions">
      <button class="primary-action" type="button" data-share-item="${escapeHtml(entry.id)}">分享这条变化</button>
      <button class="secondary-action" type="button" data-bookmark="${escapeHtml(entry.id)}" data-bookmark-kind="detail" aria-pressed="${bookmarked}" aria-label="${bookmarked ? "取消收藏" : "收藏"}${escapeHtml(entry.title)}">${bookmarked ? "取消收藏" : "收藏备用"}</button>
    </div>`;
}


function syncReaderToolbar(entry) {
  entry = presentEntry(entry);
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
