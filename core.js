const RECOMMENDATION_ORDER = new Map([
  ["adopt_now", 0],
  ["test_this_week", 1],
  ["watch", 2],
  ["ignore", 3],
]);


const MAX_FEED_BYTES = 512 * 1024;
const IDENTIFIER_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i;
const ASSET_PATH_PATTERN = /^\/assets\/(?:[A-Za-z0-9][A-Za-z0-9._-]*\/)*[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp|avif)$/i;
const URL_CONTROL_PATTERN = /[\u0000-\u001f\u007f]/u;
const SENSITIVE_QUERY_KEYS = new Set([
  "access_token",
  "api_key",
  "auth",
  "authorization",
  "credential",
  "key",
  "passwd",
  "password",
  "secret",
  "sig",
  "signature",
  "token",
]);
// Deliberately treats placeholders such as <PYTHON> as tag-shaped. Structured
// feed text must write placeholders without angle brackets.
const RAW_HTML_TAG_PATTERN = /<\s*\/?\s*[A-Za-z][^\s/>]*(?=[\s/>])[^>]*>/u;

const ITEM_FIELDS = [
  "id",
  "slug",
  "rank",
  "recommendation",
  "priorityScore",
  "kind",
  "category",
  "title",
  "deck",
  "verdict",
  "verifiedAt",
  "timeToValue",
  "evidenceLevel",
  "sourceStatus",
  "translation",
  "media",
  "scores",
  "gates",
  "whyNow",
  "workflow",
  "experiment",
  "evidence",
  "limitations",
  "tags",
];
const SCORE_FIELDS = [
  "immediate_workflow_impact",
  "ai_native_causality",
  "proven_utility",
  "workflow_reconfiguration",
  "evidence_quality",
  "learning_leverage",
];


function assertObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be a plain object`);
  }
}


function assertExactKeys(value, label, required, optional = []) {
  assertObject(value, label);
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new Error(`${label} has unknown field: ${key}`);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      throw new Error(`${label} is missing required field: ${key}`);
    }
  }
}


function assertText(value, label, maxLength) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${label} must be non-empty text`);
  }
  const length = [...value].length;
  if (length > maxLength) {
    throw new RangeError(`${label} must be at most ${maxLength} code points`);
  }
  assertNoRawHtml(value, label);
}


function assertNoRawHtml(value, label) {
  if (!RAW_HTML_TAG_PATTERN.test(value)) return;
  throw new Error(
    `${label} contains raw HTML tag-shaped text; write placeholders without angle brackets`,
  );
}


function assertNullableText(value, label, maxLength) {
  if (value === null) return;
  assertText(value, label, maxLength);
}


function assertTextArray(value, label, { min = 0, max, itemMax }) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new RangeError(`${label} must contain ${min}-${max} entries`);
  }
  value.forEach((entry, index) => assertText(entry, `${label} entry ${index + 1}`, itemMax));
}


function assertNumber(value, label, min, max, { integer = false } = {}) {
  if (
    typeof value !== "number"
    || !Number.isFinite(value)
    || value < min
    || value > max
    || (integer && !Number.isInteger(value))
  ) {
    throw new RangeError(`${label} must be ${integer ? "an integer " : ""}between ${min} and ${max}`);
  }
}


function assertBoolean(value, label) {
  if (typeof value !== "boolean") {
    throw new TypeError(`${label} must be a boolean`);
  }
}


function assertIdentifier(value, label, maxLength = 100) {
  assertText(value, label, maxLength);
  if (!IDENTIFIER_PATTERN.test(value)) {
    throw new Error(`${label} must use only letters, numbers, dots, underscores, or hyphens`);
  }
}


function assertHttpsUrl(value, label) {
  assertUrlText(value, label);
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTPS URL`);
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) {
    throw new Error(`${label} must be a valid HTTPS URL`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must use HTTPS without embedded credentials`);
  }
  for (const key of parsed.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLocaleLowerCase("en-US"))) {
      throw new Error(`${label} must not contain a sensitive query key`);
    }
  }
}


function assertUrlText(value, label) {
  if (typeof value !== "string" || value === "") {
    throw new TypeError(`${label} must be a non-empty URL`);
  }
  if (value !== value.trim() || URL_CONTROL_PATTERN.test(value)) {
    throw new Error(`${label} must be trimmed and contain no C0 or DEL control characters`);
  }
  if ([...value].length > 2048) {
    throw new RangeError(`${label} must be at most 2048 code points`);
  }
  assertNoRawHtml(value, label);
}


function isSameOriginAssetPath(value) {
  return typeof value === "string" && ASSET_PATH_PATTERN.test(value);
}


function assertMediaSource(value, label) {
  assertUrlText(value, label);
  if (isSameOriginAssetPath(value)) return;
  try {
    assertHttpsUrl(value, label);
    return;
  } catch (error) {
    if (/sensitive query key|embedded credentials/iu.test(error?.message ?? "")) throw error;
  }
  throw new Error(
    `${label} must be an HTTPS URL or same-origin /assets/ inert raster path`,
  );
}


function assertSerializedSize(feed) {
  let serialized;
  try {
    serialized = JSON.stringify(feed);
  } catch {
    throw new Error("feed must be serializable JSON");
  }
  if (new TextEncoder().encode(serialized).byteLength > MAX_FEED_BYTES) {
    throw new RangeError("serialized UTF-8 feed must not exceed 512 KiB");
  }
}


function validateTranslation(translation, itemLabel) {
  const label = `${itemLabel} translation`;
  assertExactKeys(translation, label, ["sourceLanguage", "originalTitle", "approach"]);
  assertText(translation.sourceLanguage, `${label} sourceLanguage`, 24);
  assertNullableText(translation.originalTitle, `${label} originalTitle`, 240);
  assertText(translation.approach, `${label} approach`, 500);
  if (!translation.sourceLanguage.toLocaleLowerCase().startsWith("zh")) {
    assertText(translation.originalTitle, `${label} originalTitle`, 240);
  }
}


function validateMedia(mediaEntries, itemLabel) {
  if (!Array.isArray(mediaEntries) || mediaEntries.length > 6) {
    throw new RangeError(`${itemLabel} media must contain 0-6 entries`);
  }
  mediaEntries.forEach((media, index) => {
    const label = `${itemLabel} media entry ${index + 1}`;
    assertExactKeys(media, label, ["type", "src", "alt", "caption", "sourceUrl", "focus"]);
    if (!["screenshot", "diagram"].includes(media.type)) {
      throw new Error(`${itemLabel} media type must be screenshot or diagram`);
    }
    assertMediaSource(media.src, `${itemLabel} media src`);
    assertText(media.alt, `${itemLabel} media alt`, 500);
    assertText(media.caption, `${itemLabel} media caption`, 500);
    assertHttpsUrl(media.sourceUrl, `${itemLabel} media sourceUrl`);
    assertText(media.focus, `${itemLabel} media focus`, 1000);
  });
}


function validateScores(scores, itemLabel) {
  assertExactKeys(scores, `${itemLabel} scores`, SCORE_FIELDS);
  for (const field of SCORE_FIELDS) {
    assertNumber(scores[field], `${itemLabel} scores ${field}`, 0, 5);
  }
}


function validateGates(gates, itemLabel) {
  assertExactKeys(gates, `${itemLabel} gates`, [
    "availabilityConfirmed",
    "reproducibleTest",
    "reversibleTrial",
    "failures",
  ]);
  for (const field of ["availabilityConfirmed", "reproducibleTest", "reversibleTrial"]) {
    assertBoolean(gates[field], `${itemLabel} gates ${field}`);
  }
  assertTextArray(gates.failures, `${itemLabel} gates failures`, { min: 0, max: 12, itemMax: 500 });
}


function validateWorkflow(workflow, itemLabel) {
  assertExactKeys(workflow, `${itemLabel} workflow`, ["before", "transition", "after"]);
  for (const stage of ["before", "transition", "after"]) {
    assertText(workflow[stage], `${itemLabel} workflow ${stage}`, 1000);
  }
}


function validateExperiment(experiment, itemLabel) {
  assertObject(experiment, `${itemLabel} experiment`);
  assertTextArray(experiment.steps, `${itemLabel} experiment steps`, { min: 1, max: 8, itemMax: 500 });
  assertExactKeys(experiment, `${itemLabel} experiment`, [
    "duration",
    "steps",
    "successMetric",
    "stopCondition",
  ]);
  assertText(experiment.duration, `${itemLabel} experiment duration`, 80);
  assertText(experiment.successMetric, `${itemLabel} experiment successMetric`, 1000);
  assertText(experiment.stopCondition, `${itemLabel} experiment stopCondition`, 1000);
}


function validateEvidence(entries, itemLabel) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 12) {
    throw new RangeError(`${itemLabel} evidence must contain 1-12 entries`);
  }
  entries.forEach((evidence, index) => {
    const label = `${itemLabel} evidence entry ${index + 1}`;
    assertExactKeys(evidence, label, ["label", "type", "url", "note"]);
    assertText(evidence.label, `${itemLabel} evidence label`, 160);
    assertText(evidence.type, `${itemLabel} evidence type`, 80);
    if (evidence.url !== null) {
      assertHttpsUrl(evidence.url, `${itemLabel} evidence url`);
    }
    assertText(evidence.note, `${itemLabel} evidence note`, 1000);
  });
}


function validateItem(entry, seenIds, seenSlugs) {
  assertExactKeys(entry, "item", ITEM_FIELDS);
  assertIdentifier(entry.id, "item id", 80);
  assertIdentifier(entry.slug, `item ${entry.id} slug`, 100);
  if (seenIds.has(entry.id)) {
    throw new Error(`duplicate item id: ${entry.id}`);
  }
  if (seenSlugs.has(entry.slug)) {
    throw new Error(`duplicate item slug: ${entry.slug}`);
  }
  seenIds.add(entry.id);
  seenSlugs.add(entry.slug);

  assertNumber(entry.rank, `item ${entry.id} rank`, 1, 1000, { integer: true });
  assertText(entry.recommendation, `item ${entry.id} recommendation`, 24);
  if (!RECOMMENDATION_ORDER.has(entry.recommendation)) {
    throw new Error(`unknown recommendation: ${entry.recommendation}`);
  }
  assertNumber(entry.priorityScore, `item ${entry.id} priorityScore`, 0, 100);
  assertText(entry.kind, `item ${entry.id} kind`, 40);
  assertText(entry.category, `item ${entry.id} category`, 60);
  assertText(entry.title, `item ${entry.id} title`, 80);
  assertText(entry.deck, `item ${entry.id} deck`, 240);
  assertText(entry.verdict, `item ${entry.id} verdict`, 60);
  assertText(entry.verifiedAt, `item ${entry.id} verifiedAt`, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.verifiedAt)) {
    throw new Error(`item ${entry.id} verifiedAt must use YYYY-MM-DD`);
  }
  assertText(entry.timeToValue, `item ${entry.id} timeToValue`, 80);
  assertText(entry.evidenceLevel, `item ${entry.id} evidenceLevel`, 80);
  assertText(entry.sourceStatus, `item ${entry.id} sourceStatus`, 80);
  validateTranslation(entry.translation, `item ${entry.id}`);
  validateMedia(entry.media, `item ${entry.id}`);
  validateScores(entry.scores, `item ${entry.id}`);
  validateGates(entry.gates, `item ${entry.id}`);
  assertText(entry.whyNow, `item ${entry.id} whyNow`, 1000);
  validateWorkflow(entry.workflow, `item ${entry.id}`);
  validateExperiment(entry.experiment, `item ${entry.id}`);
  validateEvidence(entry.evidence, `item ${entry.id}`);
  assertTextArray(entry.limitations, `item ${entry.id} limitations`, { min: 1, max: 12, itemMax: 1000 });
  assertTextArray(entry.tags, `item ${entry.id} tags`, { min: 0, max: 12, itemMax: 60 });
}


function validateEdition(edition) {
  assertExactKeys(
    edition,
    "edition",
    ["id", "date", "label", "status", "thesis", "stage", "methodologyVersion"],
    ["sourceRunId"],
  );
  assertIdentifier(edition.id, "edition id", 80);
  assertText(edition.date, "edition date", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(edition.date)) {
    throw new Error("edition date must use YYYY-MM-DD");
  }
  assertText(edition.label, "edition label", 80);
  assertText(edition.status, "edition status", 16);
  if (!["preview", "published"].includes(edition.status)) {
    throw new Error("edition status must be preview or published");
  }
  assertText(edition.thesis, "edition thesis", 1000);
  assertText(edition.stage, "edition stage", 80);
  assertText(edition.methodologyVersion, "edition methodologyVersion", 24);
  if (Object.hasOwn(edition, "sourceRunId")) {
    assertIdentifier(edition.sourceRunId, "edition sourceRunId", 80);
  }
}


function validateNoise(entries) {
  if (!Array.isArray(entries) || entries.length > 20) {
    throw new RangeError("feed noise must contain 0-20 entries");
  }
  entries.forEach((entry, index) => {
    const label = `noise entry ${index + 1}`;
    assertExactKeys(entry, label, ["title", "reason", "returnWhen"]);
    assertText(entry.title, `${label} title`, 240);
    assertText(entry.reason, `${label} reason`, 1000);
    assertText(entry.returnWhen, `${label} returnWhen`, 1000);
  });
}


function validateMethodology(methodology) {
  assertExactKeys(methodology, "methodology", ["qualityGates", "priorityRules"]);
  assertTextArray(methodology.qualityGates, "methodology qualityGates", {
    min: 1,
    max: 20,
    itemMax: 1000,
  });
  assertTextArray(methodology.priorityRules, "methodology priorityRules", {
    min: 1,
    max: 20,
    itemMax: 1000,
  });
}


export function validateFeed(feed) {
  assertObject(feed, "feed");
  assertSerializedSize(feed);
  assertExactKeys(feed, "feed", ["schemaVersion", "edition", "items", "noise", "methodology"]);
  if (feed.schemaVersion !== 1) {
    throw new Error("unsupported feed schemaVersion");
  }
  validateEdition(feed.edition);
  if (!Array.isArray(feed.items) || feed.items.length < 1 || feed.items.length > 8) {
    throw new RangeError("feed items must contain 1-8 entries");
  }
  const seenIds = new Set();
  const seenSlugs = new Set();
  feed.items.forEach((entry) => validateItem(entry, seenIds, seenSlugs));
  validateNoise(feed.noise);
  validateMethodology(feed.methodology);
  return true;
}


export function validatePublishedFeed(feed) {
  validateFeed(feed);
  if (feed.edition.status !== "published") {
    throw new Error("public feed requires published status");
  }
  assertIdentifier(feed.edition.sourceRunId, "edition sourceRunId", 80);
  for (const entry of feed.items) {
    const allEvidenceIsPublic = entry.evidence.every((evidence) => typeof evidence.url === "string");
    if (!allEvidenceIsPublic) {
      throw new Error(
        `item ${entry.id} requires every evidence entry to have a public evidence url using HTTPS`,
      );
    }
    for (const media of entry.media) {
      if (!isSameOriginAssetPath(media.src)) {
        throw new Error(`item ${entry.id} published media src must be a same-origin /assets/ path`);
      }
    }
  }
  return true;
}


export function validateLoadedFeed(feed, policy) {
  if (policy === "preview") return validateFeed(feed);
  if (policy === "published") return validatePublishedFeed(feed);
  throw new Error('feed policy must be explicitly "preview" or "published"');
}


export function rankItems(items) {
  return [...items].sort((left, right) => {
    const recommendationDelta =
      (RECOMMENDATION_ORDER.get(left.recommendation) ?? 99)
      - (RECOMMENDATION_ORDER.get(right.recommendation) ?? 99);
    if (recommendationDelta !== 0) return recommendationDelta;
    if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
    return (left.rank ?? Number.MAX_SAFE_INTEGER) - (right.rank ?? Number.MAX_SAFE_INTEGER);
  });
}


export function filterItems(items, filters = {}) {
  const recommendation = filters.recommendation ?? "all";
  const category = filters.category ?? "all";
  const query = String(filters.query ?? "").trim().toLocaleLowerCase("zh-CN");

  return rankItems(items).filter((entry) => {
    if (recommendation !== "all" && entry.recommendation !== recommendation) return false;
    if (category !== "all" && entry.category !== category) return false;
    if (!query) return true;
    const haystack = [
      entry.title,
      entry.deck,
      entry.verdict,
      entry.whyNow,
      entry.category,
      ...(entry.tags ?? []),
    ].join(" ").toLocaleLowerCase("zh-CN");
    return haystack.includes(query);
  });
}


export function findItemFromHash(items, hash) {
  const match = /^#item\/([^/?#]+)$/.exec(hash ?? "");
  if (!match) return null;
  let slug;
  try {
    slug = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return items.find((entry) => entry.slug === slug) ?? null;
}


export function buildShareText(entry, baseUrl) {
  const canonicalBase = String(baseUrl).split("#")[0].replace(/\/$/, "");
  return {
    title: `${entry.title}｜真变化`,
    text: `${entry.verdict}：${entry.title}。${entry.deck}`,
    url: `${canonicalBase}#item/${encodeURIComponent(entry.slug)}`,
  };
}
