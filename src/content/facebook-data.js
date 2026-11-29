(function (root) {
  "use strict";

  const marker = "data-fcc-facebook-kind";
  let rootElement;
  let reactKey;
  let scanPending = false;

  function classifyFeedUnit(feedUnit, unitTypename) {
    if (!feedUnit || typeof feedUnit !== "object") return "";
    if (feedUnit.sponsored_data?.ad_id || feedUnit.th_dat_spo != null) return "sponsored";
    // CAN_SUBSCRIBE 只代表「你還沒追蹤這位作者」，不是推薦訊號。
    if (
      feedUnit.to?.viewer_forum_join_state === "CAN_JOIN" ||
      unitTypename === "GroupsYouShouldJoinFeedUnit"
    ) {
      return "suggested";
    }
    return "";
  }

  // 朋友留言或朋友被標註時，作者名稱上方會多一行動態，這種貼文要保留。
  const socialContextLabels = Object.freeze([
    "已留言回應",
    "被標註",
    "被標記",
    "commented on",
    "tagged in",
  ]);

  const ctaLabels = /^(加入|追蹤|join|follow)$/i;

  function getProfileScope(element) {
    return (
      element?.querySelectorAll("[data-ad-rendering-role='profile_name']")[0] ||
      element?.querySelectorAll("header")[0] ||
      null
    );
  }

  // 只看作者名稱上方的文字，貼文內文和留言都可能剛好含有同樣的字。
  function hasSocialContext(element, profile) {
    const text = String(element?.textContent || "").toLowerCase();
    const byline = String(profile?.textContent || "").toLowerCase();
    const at = byline ? text.indexOf(byline) : -1;
    if (at <= 0) return false;
    const above = text.slice(0, at);
    return socialContextLabels.some((label) => above.includes(label));
  }

  // 「──和某人」只代表作者和對方一起發文，不保證對方是朋友，不能當保留依據。
  function hasFriendActivity(element) {
    const profile = getProfileScope(element);
    return Boolean(profile) && hasSocialContext(element, profile);
  }

  function hasProfileCta(profile) {
    return ["[role='button']", "button", "a"].some((selector) =>
      [...profile.querySelectorAll(selector)].some((action) =>
        ctaLabels.test((action.innerText || action.textContent || "").trim()),
      ),
    );
  }

  function hasSuggestedProfileAction(element, locationLike) {
    // 分享貼文裡可能還有另一段作者區塊，帶自己的加入按鈕，只看第一段。
    const profile = getProfileScope(element);
    if (!profile || !hasProfileCta(profile)) return false;
    if (hasFriendActivity(element)) return false;

    // 目前已開啟社團裡的貼文本來就有加入按鈕。
    const currentGroupPath = String(locationLike?.pathname || "").match(
      /^\/groups\/[^/]+/,
    )?.[0];
    if (!currentGroupPath) return true;
    return ![...profile.querySelectorAll("a[href]")].some((link) => {
      const path = String(link.pathname || "").replace(/\/+$/, "");
      return path === currentGroupPath || path.startsWith(`${currentGroupPath}/`);
    });
  }

  function hasResharedReel(fiber) {
    const stack = fiber?.child ? [fiber.child] : [];
    while (stack.length) {
      const current = stack.pop();
      if (
        componentName(current.type).includes("CometFeedStoryFBReelsAttachment") &&
        current.memoizedProps?.isReshare === true
      ) {
        return true;
      }
      if (current.child) stack.push(current.child);
      if (current.sibling) stack.push(current.sibling);
    }
    return false;
  }

  function getReactRoot() {
    if (!rootElement?.isConnected || !reactKey) {
      rootElement = [...document.querySelectorAll("[id^='mount_']")].find((element) => {
        reactKey = Object.getOwnPropertyNames(element).find((key) =>
          key.startsWith("__reactContainer$"),
        );
        return reactKey;
      });
    }
    const container = rootElement && rootElement[reactKey];
    return container?.stateNode?.current || container;
  }

  function findHostElement(fiber) {
    const stack = fiber.child ? [fiber.child] : [];
    while (stack.length) {
      const current = stack.pop();
      if (current.stateNode?.nodeType === Node.ELEMENT_NODE) return current.stateNode;
      if (current.sibling) stack.push(current.sibling);
      if (current.child) stack.push(current.child);
    }
    return null;
  }

  function getMarkerTarget(element) {
    return element?.closest("[role='dialog']") || element;
  }

  // 使用者自己點開的對話框不標記，誤判一次就會讓整個彈窗空白或整個消失。
  function isInDialog(element) {
    return Boolean(element?.closest("[role='dialog']"));
  }

  function componentName(type) {
    return typeof type === "function" ? type.displayName || type.name || "" : "";
  }

  function scanFacebookData() {
    const reactRoot = getReactRoot();
    if (!reactRoot) return;

    const marked = new Map();
    const stack = [reactRoot];
    while (stack.length) {
      const fiber = stack.pop();
      const props = fiber.memoizedProps;
      if (componentName(fiber.type).includes("CometFeedUnitErrorBoundary")) {
        const element = findHostElement(fiber);
        const kind =
          (hasResharedReel(fiber) ? "friend-reel" : "") ||
          classifyFeedUnit(props?.feedUnit, props?.unitTypename) ||
          (hasSuggestedProfileAction(element, location) ? "suggested" : "");
        // 資料層的推薦先判，朋友帶進來的貼文要在這裡再留一次。
        const friendActivity = kind === "suggested" && hasFriendActivity(element);
        const target = getMarkerTarget(element);
        if (target && kind && !friendActivity && !isInDialog(element)) {
          marked.set(target, kind);
        }
      }
      if (fiber.child) stack.push(fiber.child);
      if (fiber.sibling) stack.push(fiber.sibling);
    }

    for (const element of marked.keys()) {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (marked.has(parent)) {
          marked.delete(element);
          break;
        }
      }
    }

    for (const element of document.querySelectorAll(`[${marker}]`)) {
      if (!marked.has(element)) element.removeAttribute(marker);
    }
    for (const [element, kind] of marked) {
      if (element.getAttribute(marker) !== kind) element.setAttribute(marker, kind);
    }
  }

  function requestScan() {
    if (scanPending) return;
    scanPending = true;
    queueMicrotask(() => {
      scanPending = false;
      scanFacebookData();
    });
  }

  root.FCCFacebookData = Object.freeze({
    classifyFeedUnit,
    hasResharedReel,
    hasSuggestedProfileAction,
    getMarkerTarget,
    isInDialog,
  });
  if (typeof document !== "undefined") {
    document.addEventListener("fcc:scan-facebook-data", requestScan);
  }
})(globalThis);
