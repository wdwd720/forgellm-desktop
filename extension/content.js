// ForgeLLM Content Script

const CONTENT_MESSAGE_CHANNEL = "forge-content-action";
const CONTENT_PING_TYPE = "__forge_ping__";
const CONTENT_CONTEXT_INVALIDATED_ERROR = "ForgeLLM content context was invalidated by navigation.";
const CLICKABLE_SELECTOR = [
  "a[href]",
  "button",
  "[role=\"button\"]",
  "[role=\"link\"]",
  "input[type=\"button\"]",
  "input[type=\"submit\"]",
  "summary",
  "label[for]",
].join(", ");
const RESULT_CANDIDATE_ROOT_SELECTOR = [
  "main",
  "[role=\"main\"]",
  "#search",
  "#centerCol",
].join(", ");
const RESULT_CANDIDATE_CONTAINER_SELECTOR = [
  "[data-asin]:not([data-asin=\"\"])",
  "[data-component-type=\"s-search-result\"]",
  "[data-component-type]",
  "article",
  "li",
  "[role=\"listitem\"]",
  ".s-result-item",
  ".sg-col-inner",
  ".product",
  ".product-card",
  ".search-result",
].join(", ");
const PRODUCT_PAGE_ACTION_ROOT_SELECTOR = [
  "#desktop_buybox",
  "#buybox",
  "#buybox_feature_div",
  "#rightCol",
  "[data-feature-name*=\"buybox\"]",
  "[data-feature-name*=\"BuyBox\"]",
  "[data-feature-name*=\"addToCart\"]",
  "[data-feature-name*=\"buyNow\"]",
  "[id*=\"buybox\"]",
  "[id*=\"BuyBox\"]",
].join(", ");
const PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR = [
  "#ppd",
  "#centerCol",
  "main",
  "[role=\"main\"]",
].join(", ");
const PRODUCT_PAGE_ACTION_SELECTOR = [
  "button",
  "input[type=\"submit\"]",
  "input[type=\"button\"]",
  "a[href]",
  "[role=\"button\"]",
].join(", ");
const PRODUCT_PAGE_RELATED_REGION_SELECTOR = [
  "[data-feature-name*=\"bundle\"]",
  "[data-feature-name*=\"sims\"]",
  "[data-feature-name*=\"similarities\"]",
  "[id*=\"bundle\"]",
  "[id*=\"sims\"]",
  ".a-carousel",
].join(", ");
const PRODUCT_PAGE_STICKY_REGION_SELECTOR = [
  "[data-feature-name*=\"sticky\"]",
  "[id*=\"sticky\"]",
  "[class*=\"sticky\"]",
].join(", ");
const PRODUCT_PAGE_MODAL_REGION_SELECTOR = [
  "[role=\"dialog\"]",
  ".a-modal",
].join(", ");
const SHOPPING_BADGE_LABELS = new Set([
  "sponsored",
  "overall pick",
  "best seller",
  "amazon's choice",
  "amazon choice",
  "add to cart",
  "buy now",
  "see options",
  "shop now",
  "more buying choices",
  "save",
  "coupon",
  "limited time deal",
  "prime",
  "prime delivery",
  "free delivery",
  "free shipping",
  "delivery",
  "shipping",
]);
const SHOPPING_BADGE_PATTERN =
  /\b(sponsored|overall pick|best seller|amazon'?s choice|add to cart|buy now|see options|shop now|more buying choices|coupon|save(?: with coupon)?|limited time deal|free delivery|free shipping|prime(?: delivery)?|delivery|shipping)\b/i;
const SHOPPING_META_ONLY_PATTERN =
  /^(?:\$ ?\d+(?:\.\d{1,2})?|\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)|prime(?: delivery)?|free delivery|free shipping|delivery|shipping)$/i;

function errorMessage(err) {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err?.message === "string" && err.message) {
    return err.message;
  }
  return String(err || "Unknown content-script error.");
}

function normalizeToken(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function cleanVisibleText(value, maxLength = 240) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function extractPriceText(value) {
  const match = String(value || "").match(/\$ ?\d+(?:\.\d{1,2})?/);
  return match ? match[0] : null;
}

function escapeCssAttributeValue(value) {
  return String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeCssIdentifier(value) {
  if (typeof window.CSS?.escape === "function") {
    return window.CSS.escape(String(value || ""));
  }

  return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function buildHrefSelector(href) {
  if (!href) {
    return null;
  }

  try {
    const parsed = new URL(href, window.location.href);
    if (!/^https?:$/i.test(parsed.protocol) || /void\s*\(\s*0\s*\)/i.test(href)) {
      return null;
    }
    const fragment = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : parsed.hostname;
    if (!fragment) {
      return null;
    }
    return `a[href*="${escapeCssAttributeValue(fragment)}"]`;
  } catch {
    return null;
  }
}

function isLikelyProductDetailUrl(url) {
  return /\/dp\/|\/gp\/product\/|\/product\/|\/item\/|\/p\//i.test(String(url || "").toLowerCase());
}

function isJunkShoppingHref(rawHref, resolvedHref) {
  const normalizedRaw = cleanVisibleText(rawHref || "", 240).toLowerCase();
  const normalizedResolved = cleanVisibleText(resolvedHref || "", 300).toLowerCase();
  if (!normalizedRaw && !normalizedResolved) {
    return true;
  }
  if (
    normalizedRaw === "#" ||
    normalizedRaw.startsWith("#") ||
    normalizedRaw.startsWith("javascript:") ||
    normalizedResolved.startsWith("javascript:") ||
    /void\s*\(\s*0\s*\)/i.test(normalizedRaw) ||
    /void\s*\(\s*0\s*\)/i.test(normalizedResolved)
  ) {
    return true;
  }

  try {
    const parsed = new URL(normalizedResolved || normalizedRaw, window.location.href);
    return !/^https?:$/i.test(parsed.protocol);
  } catch {
    return true;
  }
}

function isLikelyShoppingProductHref(href) {
  return /\/dp\/|\/gp\/product\/|\/product\/|\/item\/|\/p\//i.test(String(href || "").toLowerCase());
}

function isBadShoppingCandidateText(text) {
  const normalized = normalizeToken(text);
  if (!normalized || normalized.length < 10) {
    return true;
  }
  if (SHOPPING_BADGE_LABELS.has(normalized) || SHOPPING_META_ONLY_PATTERN.test(normalized)) {
    return true;
  }
  if (normalized.split(/\s+/).length <= 4 && SHOPPING_BADGE_PATTERN.test(normalized)) {
    return true;
  }
  if (/^\$ ?\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return true;
  }
  if (/^\d+(?:\.\d+)?\s*(?:star|stars|ratings?|reviews?)$/.test(normalized)) {
    return true;
  }
  return false;
}

function hasShoppingProductSignals(contextText, priceText) {
  const normalizedContext = cleanVisibleText(contextText || "", 400).toLowerCase();
  return (
    Boolean(priceText) ||
    /\$ ?\d/.test(normalizedContext) ||
    /\b(star|stars|ratings?|reviews?|prime|delivery|in stock|returns?)\b/i.test(normalizedContext)
  );
}

function getResultCandidateRoot(anchor) {
  return (
    anchor.closest("[data-asin]:not([data-asin=\"\"])") ||
    anchor.closest("[data-component-type=\"s-search-result\"]") ||
    anchor.closest(RESULT_CANDIDATE_CONTAINER_SELECTOR) ||
    anchor.closest("main, [role=\"main\"]") ||
    anchor.parentElement
  );
}

function getResultCandidateContext(anchor, fallbackText) {
  const root = getResultCandidateRoot(anchor);
  const contextText = cleanVisibleText(root?.innerText || root?.textContent || fallbackText || "");
  return contextText || fallbackText || "";
}

function classifyResultCandidate(anchor, rawHref, href, text, contextText) {
  const lowerHref = String(href || "").toLowerCase();
  const lowerText = String(text || "").toLowerCase();
  const lowerContext = String(contextText || "").toLowerCase();
  const inNav = Boolean(anchor.closest("header, nav, footer, [role=\"navigation\"], [role=\"banner\"]"));
  const inAside = Boolean(anchor.closest("aside, [role=\"complementary\"]"));
  const hasPrice = /\$ ?\d/.test(contextText);
  const hasProductSignals = hasShoppingProductSignals(contextText, extractPriceText(contextText));
  const isLikelyRefinementHref =
    /\/s\?|\/search/i.test(lowerHref) ||
    /\/gp\/browse/i.test(lowerHref) ||
    /\/stores/i.test(lowerHref) ||
    /\/b\//i.test(lowerHref) ||
    /\/c\//i.test(lowerHref) ||
    /[?&](k|rh|node|bbn|ref)=/i.test(lowerHref);
  const looksLikeFilterContext = /\b(filter|department|brand|sort by|customer reviews|prime|delivery)\b/i.test(
    lowerContext,
  );
  const looksLikePromoContext = /\b(sponsored|deal|promotion|advertisement)\b/i.test(lowerContext);

  if (isBadShoppingCandidateText(text) || isJunkShoppingHref(rawHref, href)) {
    return looksLikePromoContext ? "promo" : inAside || looksLikeFilterContext ? "filter" : "navigation";
  }
  if ((isLikelyShoppingProductHref(href) || hasProductSignals) && !inNav && !inAside && !isLikelyRefinementHref) {
    return "product";
  }
  if (looksLikePromoContext && !hasPrice) {
    return "promo";
  }
  if (inAside || looksLikeFilterContext) {
    return "filter";
  }
  if (inNav || isLikelyRefinementHref || lowerText.split(/\s+/).length <= 2) {
    return "navigation";
  }
  return hasPrice ? "product" : "unknown";
}

function scoreResultCandidate(anchor, rawHref, href, text, contextText, candidateKind) {
  if (
    !text ||
    isBadShoppingCandidateText(text) ||
    isJunkShoppingHref(rawHref, href) ||
    candidateKind === "navigation" ||
    candidateKind === "filter" ||
    candidateKind === "promo"
  ) {
    return Number.NEGATIVE_INFINITY;
  }

  const lowerContext = String(contextText || "").toLowerCase();
  let score = 0;
  if (candidateKind === "product") {
    score += 6;
  }
  if (isLikelyShoppingProductHref(href)) {
    score += 6;
  }
  if (hasShoppingProductSignals(contextText, extractPriceText(contextText))) {
    score += 3;
  }
  if (/\b(star|stars|ratings?|reviews?)\b/i.test(lowerContext)) {
    score += 1;
  }
  if (text.length >= 18 && text.length <= 180) {
    score += 1;
  }
  if (normalizeToken(text).split(/\s+/).length >= 3) {
    score += 1;
  }
  if (anchor.closest("header, nav, footer, aside, [role=\"navigation\"], [role=\"banner\"], [role=\"complementary\"]")) {
    score -= 10;
  }
  return score;
}

function buildResultCandidateFromRoot(root, ordinal) {
  const anchors = Array.from(root?.querySelectorAll?.("a[href]") || []);
  let bestCandidate = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const anchor of anchors) {
    if (!isVisibleElement(anchor) || isDisabledElement(anchor)) {
      continue;
    }

    const rawHref = cleanVisibleText(anchor.getAttribute("href") || "", 300);
    const href = cleanVisibleText(anchor.href || rawHref, 300);
    const text = cleanVisibleText(anchor.innerText || anchor.textContent || "", 160);
    const contextText = cleanVisibleText(root?.innerText || root?.textContent || text || "", 400);
    const candidateKind = classifyResultCandidate(anchor, rawHref, href, text, contextText);
    const score = scoreResultCandidate(anchor, rawHref, href, text, contextText, candidateKind);

    if (score <= bestScore || score < 6) {
      continue;
    }

    bestScore = score;
    bestCandidate = {
      text,
      href: href || null,
      selector: buildHrefSelector(href),
      ordinal,
      candidateKind,
      priceText: extractPriceText(contextText),
      contextText,
    };
  }

  return bestCandidate;
}

function collectResultCandidates() {
  const roots = Array.from(document.querySelectorAll(RESULT_CANDIDATE_ROOT_SELECTOR));
  const searchRoots = roots.length ? roots : [document.body];
  const seen = new Set();
  const candidates = [];
  const candidateRoots = searchRoots.flatMap((root) => Array.from(root.querySelectorAll(RESULT_CANDIDATE_CONTAINER_SELECTOR)));
  const rootPool = candidateRoots.length ? candidateRoots : searchRoots;

  for (const root of rootPool) {
    if (!root || !isVisibleElement(root)) {
      continue;
    }
    if (root.parentElement?.closest?.(RESULT_CANDIDATE_CONTAINER_SELECTOR)) {
      continue;
    }

    const candidate = buildResultCandidateFromRoot(root, candidates.length + 1);
    if (!candidate) {
      continue;
    }

    const key = `${candidate.href}::${normalizeToken(candidate.text)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    candidates.push(candidate);

    if (candidates.length >= 12) {
      break;
    }
  }

  return candidates;
}

function getProductPageActionControlType(element) {
  const tagName = element?.tagName?.toLowerCase();
  if (tagName === "button") {
    return "button";
  }
  if (tagName === "input") {
    const inputType = cleanVisibleText(element.getAttribute?.("type") || "", 40).toLowerCase();
    if (inputType === "submit") {
      return "input_submit";
    }
    if (inputType === "button") {
      return "input_button";
    }
  }
  if (tagName === "a") {
    return "anchor";
  }
  if (element?.getAttribute?.("role") === "button") {
    return "role_button";
  }
  return "unknown";
}

function getProductPageActionContainerHint(root, element) {
  const container =
    root ||
    element.closest(PRODUCT_PAGE_ACTION_ROOT_SELECTOR) ||
    element.closest(PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR) ||
    element.parentElement;
  if (!container) {
    return null;
  }

  const featureName = cleanVisibleText(container.getAttribute?.("data-feature-name") || "", 120);
  if (featureName) {
    return featureName;
  }
  const id = cleanVisibleText(container.id || "", 120);
  if (id) {
    return `#${id}`;
  }
  const className = cleanVisibleText(
    typeof container.className === "string" ? container.className : "",
    120,
  );
  return className || container.tagName?.toLowerCase() || null;
}

function getProductPageActionVisibleText(element) {
  return cleanVisibleText(
    element.innerText ||
      element.textContent ||
      element.getAttribute?.("value") ||
      element.getAttribute?.("aria-label") ||
      element.getAttribute?.("title") ||
      "",
    160,
  );
}

function getProductPageActionRegion(root, sourcePass, element) {
  if (element.closest(PRODUCT_PAGE_RELATED_REGION_SELECTOR)) {
    return "related_item";
  }
  if (element.closest(PRODUCT_PAGE_MODAL_REGION_SELECTOR)) {
    return "modal";
  }
  if (element.closest(PRODUCT_PAGE_STICKY_REGION_SELECTOR)) {
    return "sticky";
  }
  if (sourcePass === "strict-buybox" || root?.matches?.(PRODUCT_PAGE_ACTION_ROOT_SELECTOR) || element.closest(PRODUCT_PAGE_ACTION_ROOT_SELECTOR)) {
    return "primary";
  }
  return "unknown";
}

function getProductPageActionBuyBoxSignals(root, element) {
  const signalContexts = [
    root,
    element.closest("#desktop_buybox, #buybox, #buybox_feature_div, #rightCol, #centerCol, #ppd"),
    element.closest("form"),
    element.closest("#availability, #merchant-info, #corePrice_feature_div, #mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE"),
  ].filter(Boolean);
  const signalText = cleanVisibleText(
    signalContexts
      .map((node) => node?.innerText || node?.textContent || "")
      .join(" "),
    1800,
  ).toLowerCase();
  const signals = [];

  if (/\bin stock\b/i.test(signalText)) {
    signals.push("in_stock");
  }
  if (/\bquantity\b/i.test(signalText)) {
    signals.push("quantity");
  }
  if (/\b(sold by|seller)\s+amazon\.com\b|\bamazon\.com\b[\s\S]{0,24}\b(sold by|seller)\b/i.test(signalText)) {
    signals.push("seller_amazon");
  }
  if (/\b(ships from|shipped by|shipper|fulfilled by)\s+amazon\.com\b/i.test(signalText)) {
    signals.push("shipping_amazon");
  }
  if (/\brefund|replacement|return\b/i.test(signalText)) {
    signals.push("refund_or_return");
  }
  if (/\$ ?\d/.test(signalText)) {
    signals.push("price_visible");
  }

  return Array.from(new Set(signals));
}

function detectProductPageActionKind(element) {
  const combined = cleanVisibleText(
    [
      getProductPageActionVisibleText(element),
      element.getAttribute?.("aria-label"),
      element.getAttribute?.("title"),
      element.getAttribute?.("value"),
      element.getAttribute?.("name"),
      element.getAttribute?.("id"),
      element.getAttribute?.("data-action"),
    ]
      .filter(Boolean)
      .join(" "),
    240,
  ).toLowerCase();

  if (/\badd all to cart\b/i.test(combined)) {
    return "add_to_cart";
  }
  if (/\badd(?:ed)?\s+to\s+cart\b|\badd\s+to\s+cart\b/i.test(combined)) {
    return "add_to_cart";
  }
  if (/\bbuy\s+now\b|\binstant\s+buy\b/i.test(combined)) {
    return "buy_now";
  }
  if (/\bgo\s+to\s+cart\b/i.test(combined)) {
    return "go_to_cart";
  }
  if (/\bproceed\s+to\s+checkout\b|\bcheckout\b/i.test(combined)) {
    return "checkout";
  }
  if (/\bquantity\b/.test(combined)) {
    return "quantity_control";
  }
  return "unknown";
}

function buildProductPageActionSelector(element, href) {
  const id = cleanVisibleText(element.id || "", 160);
  if (id) {
    return `#${escapeCssIdentifier(id)}`;
  }

  const tag = element.tagName?.toLowerCase() || "button";
  const name = cleanVisibleText(element.getAttribute?.("name") || "", 120);
  if (name) {
    return `${tag}[name="${escapeCssAttributeValue(name)}"]`;
  }

  const dataAction = cleanVisibleText(element.getAttribute?.("data-action") || "", 120);
  if (dataAction) {
    return `${tag}[data-action*="${escapeCssAttributeValue(dataAction)}"]`;
  }

  const dataTestId = cleanVisibleText(element.getAttribute?.("data-testid") || "", 120);
  if (dataTestId) {
    return `${tag}[data-testid="${escapeCssAttributeValue(dataTestId)}"]`;
  }

  const ariaLabel = cleanVisibleText(element.getAttribute?.("aria-label") || "", 120);
  if (ariaLabel && /\b(cart|buy|checkout|quantity)\b/i.test(ariaLabel)) {
    return `${tag}[aria-label*="${escapeCssAttributeValue(ariaLabel)}"]`;
  }

  const value = cleanVisibleText(element.getAttribute?.("value") || "", 120);
  if (value && /\b(cart|buy|checkout|quantity)\b/i.test(value)) {
    const inputType = cleanVisibleText(element.getAttribute?.("type") || "", 40).toLowerCase();
    return tag === "input" && inputType
      ? `${tag}[type="${escapeCssAttributeValue(inputType)}"][value="${escapeCssAttributeValue(value)}"]`
      : `${tag}[value="${escapeCssAttributeValue(value)}"]`;
  }

  const title = cleanVisibleText(element.getAttribute?.("title") || "", 120);
  if (title && /\b(cart|buy|checkout|quantity)\b/i.test(title)) {
    return `${tag}[title*="${escapeCssAttributeValue(title)}"]`;
  }

  return buildHrefSelector(href);
}

function getProductPageActionBlockedReason(element, kind, region, rawHref, href, controlType, selector, visibleText) {
  if (isDisabledElement(element)) {
    return "control-disabled";
  }
  if (region === "related_item") {
    return "related-item-region";
  }
  if (/\badd all to cart\b/i.test(visibleText)) {
    return "add-all-control";
  }
  if (element.tagName?.toLowerCase() === "a" && isJunkShoppingHref(rawHref, href)) {
    return "unsafe-href";
  }
  if (!selector && controlType !== "anchor" && !href) {
    return "button-like-without-selector";
  }
  if (kind === "unknown") {
    return "unknown-action";
  }
  return null;
}

function scoreProductPageActionCandidate(
  element,
  kind,
  region,
  selector,
  href,
  blockedReason,
  controlType,
  sourcePass,
  buyBoxSignals,
  visibleText,
) {
  let score = 0.12;

  if (kind === "add_to_cart") {
    score += 0.42;
  } else if (kind === "buy_now") {
    score += 0.28;
  } else if (kind === "go_to_cart" || kind === "checkout") {
    score += 0.24;
  } else if (kind === "quantity_control") {
    score += 0.08;
  }

  if (region === "primary") {
    score += 0.28;
  } else if (region === "sticky") {
    score += 0.16;
  } else if (region === "modal") {
    score += 0.1;
  } else if (region === "related_item") {
    score -= 0.45;
  }

  if (sourcePass === "strict-buybox") {
    score += 0.22;
  } else {
    score += 0.06;
  }

  if (controlType === "button" || controlType === "input_submit" || controlType === "input_button") {
    score += 0.16;
  } else if (controlType === "role_button") {
    score += 0.12;
  } else if (controlType === "anchor") {
    score += 0.04;
  }

  score += Math.min(buyBoxSignals.length, 5) * 0.05;

  const controlSignature = cleanVisibleText(
    [
      visibleText,
      element.id,
      element.getAttribute?.("name"),
      element.getAttribute?.("data-action"),
      element.getAttribute?.("aria-label"),
    ]
      .filter(Boolean)
      .join(" "),
    180,
  ).toLowerCase();
  if (/\badd(?:-|\s*)to(?:-|\s*)cart\b/.test(controlSignature)) {
    score += 0.18;
  }
  if (/\bbuy(?:-|\s*)now\b/.test(controlSignature)) {
    score += 0.14;
  }
  if (selector) {
    score += 0.08;
  }
  if (href && /\/gp\/cart\/|\/cart\/|\/checkout\//i.test(href)) {
    score += 0.08;
  }
  if (blockedReason) {
    score -= 0.3;
  }

  return Math.max(0, Math.min(0.99, Number(score.toFixed(2))));
}

function isStrongTrustedPurchaseCandidate(candidate) {
  if (!candidate || candidate.kind !== "add_to_cart" || candidate.disabled || candidate.blockedReason) {
    return false;
  }

  if (!candidate.selector || candidate.buyBoxRegion === "related_item") {
    return false;
  }

  if (candidate.buyBoxRegion === "primary") {
    return candidate.confidence >= 0.55;
  }

  const buttonLike =
    candidate.controlType === "button" ||
    candidate.controlType === "input_submit" ||
    candidate.controlType === "input_button" ||
    candidate.controlType === "role_button";
  return (
    buttonLike &&
    candidate.confidence >= 0.68 &&
    (candidate.sourcePass === "strict-buybox" || (candidate.buyBoxSignals || []).length >= 2)
  );
}

function sortProductPageActionCandidates(candidates) {
  const regionRank = (value) =>
    value === "primary" ? 4 : value === "sticky" ? 3 : value === "modal" ? 2 : value === "unknown" ? 1 : 0;
  const sourcePassRank = (value) => (value === "strict-buybox" ? 2 : 1);
  const controlTypeRank = (value) =>
    value === "input_submit" || value === "input_button"
      ? 4
      : value === "button"
        ? 3
        : value === "role_button"
          ? 2
          : value === "anchor"
            ? 1
            : 0;

  return [...candidates].sort(
    (left, right) =>
      regionRank(right.buyBoxRegion) - regionRank(left.buyBoxRegion) ||
      sourcePassRank(right.sourcePass) - sourcePassRank(left.sourcePass) ||
      (right.buyBoxSignals?.length || 0) - (left.buyBoxSignals?.length || 0) ||
      controlTypeRank(right.controlType) - controlTypeRank(left.controlType) ||
      right.confidence - left.confidence,
  );
}

function collectProductPageActionCandidatesFromRoots(roots, sourcePass, seen) {
  const candidates = [];

  for (const root of roots) {
    if (!root || !isVisibleElement(root)) {
      continue;
    }
    if (root.parentElement?.closest?.(sourcePass === "strict-buybox" ? PRODUCT_PAGE_ACTION_ROOT_SELECTOR : PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR)) {
      continue;
    }

    const controls = Array.from(root.querySelectorAll(PRODUCT_PAGE_ACTION_SELECTOR));
    for (const control of controls) {
      if (!control || !isVisibleElement(control)) {
        continue;
      }

      const kind = detectProductPageActionKind(control);
      const visibleText = getProductPageActionVisibleText(control);
      const rawHref = cleanVisibleText(control.getAttribute?.("href") || "", 300);
      const href = cleanVisibleText(control.href || rawHref, 300);
      const selector = buildProductPageActionSelector(control, href);
      const controlType = getProductPageActionControlType(control);
      const buyBoxSignals = getProductPageActionBuyBoxSignals(root, control);
      if (
        kind === "unknown" &&
        buyBoxSignals.length < 2 &&
        !/\b(cart|buy|checkout|quantity)\b/i.test(visibleText)
      ) {
        continue;
      }
      if (!selector && !href && controlType === "anchor") {
        continue;
      }
      const region = getProductPageActionRegion(root, sourcePass, control);
      const blockedReason = getProductPageActionBlockedReason(
        control,
        kind,
        region,
        rawHref,
        href,
        controlType,
        selector,
        visibleText,
      );

      const candidate = {
        kind,
        selector,
        href: href || null,
        visibleText,
        controlId: cleanVisibleText(control.id || "", 120) || null,
        controlName: cleanVisibleText(control.getAttribute?.("name") || "", 120) || null,
        containerHint: getProductPageActionContainerHint(root, control),
        confidence: scoreProductPageActionCandidate(
          control,
          kind,
          region,
          selector,
          href,
          blockedReason,
          controlType,
          sourcePass,
          buyBoxSignals,
          visibleText,
        ),
        disabled: isDisabledElement(control),
        blockedReason,
        buyBoxRegion: region,
        controlType,
        sourcePass,
        buyBoxSignals,
      };
      const key = `${candidate.kind}::${candidate.selector || candidate.href || ""}::${normalizeToken(candidate.visibleText)}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      candidates.push(candidate);
    }
  }

  return sortProductPageActionCandidates(candidates).slice(0, 10);
}

function collectProductPageActionCandidates() {
  if (!isLikelyProductDetailUrl(window.location.href)) {
    return [];
  }

  const seen = new Set();
  const primaryRoots = Array.from(document.querySelectorAll(PRODUCT_PAGE_ACTION_ROOT_SELECTOR)).filter(isVisibleElement);
  const strictCandidates = collectProductPageActionCandidatesFromRoots(primaryRoots, "strict-buybox", seen);
  if (strictCandidates.some((candidate) => isStrongTrustedPurchaseCandidate(candidate))) {
    return strictCandidates;
  }

  const fallbackRoots = Array.from(document.querySelectorAll(PRODUCT_PAGE_ACTION_FALLBACK_ROOT_SELECTOR)).filter(isVisibleElement);
  const fallbackCandidates = collectProductPageActionCandidatesFromRoots(fallbackRoots, "fallback-buybox", seen);
  return sortProductPageActionCandidates([...strictCandidates, ...fallbackCandidates]).slice(0, 10);
}

function readVisiblePage() {
  const title = document.title || "";
  const url = window.location.href || "";
  const text = (document.body?.innerText || "")
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 12000);

  return {
    title,
    url,
    text,
    readyState: document.readyState || null,
    resultCandidates: collectResultCandidates(),
    productPageActionCandidates: collectProductPageActionCandidates(),
  };
}

function isVisibleElement(element) {
  if (!element) {
    return false;
  }
  const style = window.getComputedStyle(element);
  if (!style) {
    return false;
  }
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isDisabledElement(element) {
  if (!element) {
    return true;
  }
  return Boolean(element.disabled) || element.getAttribute("aria-disabled") === "true";
}

function getClickableTarget(element, options = {}) {
  if (!element || typeof element.closest !== "function") {
    return null;
  }

  const clickable = element.closest(CLICKABLE_SELECTOR);
  if (!clickable) {
    return null;
  }

  if (!options.includeHidden && !isVisibleElement(clickable)) {
    return null;
  }

  if (isDisabledElement(clickable)) {
    return null;
  }

  return clickable;
}

function scoreTextCandidate(candidate, token, options = {}) {
  if (!options.includeHidden && !isVisibleElement(candidate)) {
    return Number.NEGATIVE_INFINITY;
  }

  const text = normalizeToken(candidate.innerText || candidate.textContent || "");
  if (!text || !text.includes(token)) {
    return Number.NEGATIVE_INFINITY;
  }

  let score = 0;

  if (text === token) {
    score += 1000;
  } else if (text.startsWith(token) || text.endsWith(token)) {
    score += 400;
  } else {
    score += 200;
  }

  score -= Math.min(Math.max(text.length - token.length, 0), 500);

  const clickableTarget = getClickableTarget(candidate, options);
  if (clickableTarget) {
    score += options.preferClickable ? 250 : 120;
    const clickableText = normalizeToken(clickableTarget.innerText || clickableTarget.textContent || "");
    if (clickableText === token) {
      score += 120;
    } else if (clickableText.includes(token)) {
      score += 40;
    }
  } else if (options.preferClickable) {
    score -= 200;
  }

  return score;
}

function resolveElement(selector, options = {}) {
  const normalizedSelector = String(selector || "").trim();
  if (!normalizedSelector) {
    return null;
  }

  if (!normalizedSelector.toLowerCase().startsWith("text=")) {
    return document.querySelector(normalizedSelector);
  }

  const token = normalizeToken(normalizedSelector.slice(5));
  if (!token) {
    return null;
  }

  const allElements = Array.from(document.querySelectorAll("body *"));
  let bestCandidate = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidate of allElements) {
    const score = scoreTextCandidate(candidate, token, options);
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  if (!bestCandidate) {
    return null;
  }

  if (options.preferClickable) {
    return getClickableTarget(bestCandidate, options) || bestCandidate;
  }

  return bestCandidate;
}

function waitForCondition(predicate, timeoutMs, description) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let observer = null;
    let timer = null;
    let settled = false;

    const cleanup = () => {
      if (observer) {
        observer.disconnect();
      }
      if (timer) {
        clearTimeout(timer);
      }
      window.removeEventListener("pagehide", handleNavigationInvalidated);
      window.removeEventListener("beforeunload", handleNavigationInvalidated);
    };

    const finishResolve = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve();
    };

    const finishReject = (err) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    const handleNavigationInvalidated = () => {
      finishReject(new Error(CONTENT_CONTEXT_INVALIDATED_ERROR));
    };

    const check = () => {
      try {
        if (predicate()) {
          finishResolve();
          return true;
        }
      } catch (err) {
        finishReject(err);
        return true;
      }

      if (Date.now() >= deadline) {
        finishReject(new Error(`Timed out waiting for ${description} within ${timeoutMs}ms.`));
        return true;
      }

      return false;
    };

    if (check()) {
      return;
    }

    observer = new MutationObserver(() => {
      check();
    });
    observer.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
    window.addEventListener("pagehide", handleNavigationInvalidated, { once: true });
    window.addEventListener("beforeunload", handleNavigationInvalidated, { once: true });

    timer = setTimeout(() => {
      check();
    }, timeoutMs);
  });
}

async function handleMessage(type, payload) {
  if (type === CONTENT_PING_TYPE) {
    return {
      ok: true,
      url: window.location.href || "",
      readyState: document.readyState || "",
    };
  }

  if (type === "read-page") {
    return readVisiblePage();
  }

  if (type === "click") {
    const selector = String(payload?.selector || "").trim();
    const el = resolveElement(selector, { preferClickable: true });
    if (!el) {
      throw new Error(`Element not found for selector: ${selector}`);
    }

    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "center", inline: "center" });
    }
    if (typeof el.focus === "function") {
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    }

    el.click();
    return { value: "clicked", selector, tagName: String(el.tagName || "").toLowerCase() };
  }

  if (type === "type") {
    const selector = String(payload?.selector || "").trim();
    const text = String(payload?.text ?? "");
    const el = resolveElement(selector);
    if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" && !el.isContentEditable)) {
      throw new Error(`Input element not found or not interactable: ${selector}`);
    }

    el.focus();
    if (el.isContentEditable) {
      el.textContent = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
    } else {
      el.value = text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }

    return { value: "typed", selector, length: text.length };
  }

  if (type === "clear-field") {
    const selector = String(payload?.selector || "").trim();
    const el = resolveElement(selector);
    if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" && !el.isContentEditable)) {
      throw new Error(`Input element not found or not interactable: ${selector}`);
    }
    el.focus();
    if (el.isContentEditable) {
      el.textContent = "";
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: "", inputType: "deleteContentBackward" }));
    } else {
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return { value: "cleared", selector };
  }

  if (type === "press-key") {
    const activeEl = document.activeElement || document.body;
    activeEl.dispatchEvent(new KeyboardEvent("keydown", { key: payload.key, bubbles: true }));
    activeEl.dispatchEvent(new KeyboardEvent("keyup", { key: payload.key, bubbles: true }));
    return { value: "pressed", key: payload.key };
  }

  if (type === "wait-for-selector") {
    const selector = String(payload?.selector || "").trim();
    const timeoutMs = Number.isFinite(payload?.timeoutMs) ? Number(payload.timeoutMs) : 5000;
    if (!selector) {
      throw new Error("Missing selector for wait-for-selector.");
    }

    await waitForCondition(
      () => Boolean(resolveElement(selector)),
      timeoutMs,
      `selector "${selector}"`
    );
    return { value: "selector-found", selector };
  }

  if (type === "wait-for-text") {
    const text = String(payload?.text || "").trim();
    const timeoutMs = Number.isFinite(payload?.timeoutMs) ? Number(payload.timeoutMs) : 5000;
    if (!text) {
      throw new Error("Missing text for wait-for-text.");
    }

    await waitForCondition(
      () => (document.body?.innerText || "").includes(text),
      timeoutMs,
      `text "${text}"`
    );
    return { value: "text-found", text };
  }

  if (type === "assert-selector") {
    const selector = String(payload?.selector || "").trim();
    if (!selector) {
      throw new Error("Missing selector for assert-selector.");
    }
    if (!resolveElement(selector)) {
      throw new Error(`Assertion failed: selector "${selector}" was not found on the current page.`);
    }
    return { value: "selector-asserted", selector };
  }

  if (type === "get-element-text") {
    const selector = String(payload?.selector || "").trim();
    if (!selector) {
      throw new Error("Missing selector for get-element-text.");
    }
    const el = resolveElement(selector, { includeHidden: true });
    if (!el) {
      throw new Error(`Element not found for selector: ${selector}`);
    }
    const text = String(el.innerText || el.textContent || "").trim();
    return { value: "element-text", selector, text };
  }

  throw new Error(`Unknown action type: ${type}`);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request?.channel !== CONTENT_MESSAGE_CHANNEL) {
    return undefined;
  }

  void handleMessage(request?.type, request?.payload)
    .then((result) => {
      sendResponse({ result });
    })
    .catch((err) => {
      sendResponse({ error: errorMessage(err) });
    });

  return true;
});
