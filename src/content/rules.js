(function (root) {
  "use strict";

  const FCC = root.FCC;

  const labels = Object.freeze({
    reels: ["reels", "reels and short videos", "連續短片", "連續短片和短片"],
    sponsored: ["sponsored", "贊助", "贊助內容"],
    suggested: ["suggested for you", "recommended for you", "為你推薦"],
    stories: ["stories", "限時動態"],
    suggestedGroups: ["suggested groups", "groups you might like", "推薦社團", "你可能會喜歡的社團"],
    birthdays: ["birthdays", "birthday reminders", "生日", "生日提醒"],
    notifications: ["notifications", "通知"],
    people: ["people you may know", "你可能認識的人", "你可能認識的朋友"],
    friendReel: ["friend's reel", "reel from a friend", "好友的連續短片", "朋友的連續短片"],
  });

  function normalizeText(value) {
    return String(value || "")
      .replace(/[\u00a0\u200b-\u200d\ufeff]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase();
  }

  function hasPhrase(value, phrases) {
    const normalized = normalizeText(value);
    return phrases.some((phrase) => normalized.includes(phrase));
  }

  function listHasPhrase(values, phrases) {
    return values.some((value) => hasPhrase(value, phrases));
  }

  function collectAttributeValues(element, selector, attribute) {
    const values = [];
    if (element.matches && element.matches(selector)) {
      values.push(element.getAttribute(attribute));
    }
    for (const child of element.querySelectorAll(selector)) {
      values.push(child.getAttribute(attribute));
    }
    return values.filter(Boolean).map(normalizeText);
  }

  function collectText(element, selector) {
    const values = [];
    if (element.matches && element.matches(selector)) values.push(element.textContent);
    for (const child of element.querySelectorAll(selector)) values.push(child.textContent);
    return normalizeText(values.join(" "));
  }

  // 現行版面把「為你推薦」「贊助」放在作者名稱同一列，不再是 header。
  function collectBylineText(element) {
    const profile = element.querySelector("[data-ad-rendering-role='profile_name']");
    let row = profile;
    while (row?.parentElement && row.parentElement.children.length === 1) {
      row = row.parentElement;
    }
    return normalizeText(row?.parentElement?.textContent);
  }

  function isContentReelLink(link) {
    const href = normalizeText(link.getAttribute("href"));
    return (
      !link.closest("nav, [role='navigation'], [role='tablist'], [role='tab']") &&
      /\/reels?(?:\/|\?|$)/.test(href) &&
      !/[?&](?:comment_id|reply_comment_id)=/.test(href)
    );
  }

  function collectSignals(element, locationLike) {
    const role = normalizeText(element.getAttribute("role"));
    const links = [
      ...(element.matches?.("a[href]") ? [element] : []),
      ...element.querySelectorAll("a[href]"),
    ];
    const hrefs = links.map((link) => normalizeText(link.getAttribute("href"))).filter(Boolean);
    const labelsFound = collectAttributeValues(element, "[aria-label]", "aria-label");
    const headerText = collectText(element, "header, h1, h2, h3, h4, [role='heading']");
    const headerLabels = collectAttributeValues(
      element,
      "header [aria-label], h1 [aria-label], h2 [aria-label], h3 [aria-label], [role='heading'] [aria-label]",
      "aria-label",
    );
    const path = normalizeText(locationLike && locationLike.pathname);
    const isNavigation = Boolean(element.closest("nav, [role='navigation']"));
    // 通知項目常帶「生日」「連續短片」之類的字，不排除的話整個通知彈出層會被當成區塊藏掉。
    const isInDialog = Boolean(element.closest("[role='dialog'], [role='menu']"));

    return {
      role,
      path,
      isNavigation,
      isInDialog,
      text: normalizeText(element.textContent),
      headerText,
      bylineText: collectBylineText(element),
      labels: labelsFound,
      headerLabels,
      facebookKind: normalizeText(element.getAttribute("data-fcc-facebook-kind")),
      pagelet: normalizeText(element.getAttribute("data-pagelet")),
      reelSource: normalizeText(element.getAttribute("data-fcc-reel-source")),
      hrefs,
      // 動態消息的卡片現在是 div[aria-posinset]，沒有 role="article"。
      isFeedUnit: role === "article" || element.hasAttribute("aria-posinset"),
      isDialog: role === "dialog" || role === "menu",
      hasReelLink: links.some(isContentReelLink),
      hasAdLink: hrefs.some((href) => /\/(?:ads|ad_center)(?:\/|\?|$)/.test(href)),
    };
  }

  function sponsoredHeader(signals) {
    return (
      signals.facebookKind === "sponsored" ||
      signals.hasAdLink ||
      hasPhrase(signals.headerText, labels.sponsored) ||
      hasPhrase(signals.bylineText, labels.sponsored) ||
      listHasPhrase(signals.headerLabels, labels.sponsored)
    );
  }

  function semanticSection(signals, sectionLabels) {
    return (
      !signals.isFeedUnit &&
      !signals.isInDialog &&
      (hasPhrase(signals.headerText, sectionLabels) ||
        listHasPhrase(signals.labels, sectionLabels))
    );
  }

  const rules = Object.freeze([
    {
      key: "removeReels",
      stat: "reels",
      matches(signals, settings) {
        const reel =
          !signals.isNavigation &&
          !signals.isInDialog &&
          (signals.hasReelLink ||
            semanticSection(signals, labels.reels) ||
            listHasPhrase(signals.labels, labels.reels));
        const fromFriend =
          signals.facebookKind === "friend-reel" ||
          signals.reelSource === "friend" ||
          hasPhrase(signals.headerText, labels.friendReel) ||
          listHasPhrase(signals.labels, labels.friendReel);
        return reel && !(settings.allowFriendsReels && fromFriend);
      },
    },
    {
      key: "removeStories",
      stat: "other",
      matches: (signals) => semanticSection(signals, labels.stories),
    },
    {
      key: "removeSuggestedGroups",
      stat: "other",
      matches(signals) {
        return (
          semanticSection(signals, labels.suggestedGroups) ||
          (!signals.isInDialog &&
            signals.hrefs.some((href) => /\/groups\/(?:discover|suggestions)/.test(href)))
        );
      },
    },
    {
      key: "removeBirthdayReminders",
      stat: "other",
      matches(signals) {
        return (
          semanticSection(signals, labels.birthdays) ||
          (!signals.isInDialog && signals.hrefs.some((href) => /\/events\/birthdays/.test(href)))
        );
      },
    },
    {
      key: "removePeopleYouMayKnow",
      stat: "other",
      matches: (signals) => semanticSection(signals, labels.people),
    },
    {
      key: "removeMarketplaceAds",
      stat: "other",
      matches(signals) {
        return signals.path.startsWith("/marketplace") && sponsoredHeader(signals);
      },
    },
    {
      key: "removeSearchAds",
      stat: "other",
      matches(signals) {
        return signals.path.startsWith("/search") && sponsoredHeader(signals);
      },
    },
    {
      key: "removeSponsored",
      stat: "sponsored",
      matches(signals) {
        return (
          !signals.path.startsWith("/marketplace") &&
          !signals.path.startsWith("/search") &&
          (signals.facebookKind === "sponsored" ||
            (signals.isFeedUnit && sponsoredHeader(signals)))
        );
      },
    },
    {
      key: "removeSuggested",
      stat: "suggested",
      matches(signals) {
        return (
          signals.facebookKind === "suggested" ||
          (signals.isFeedUnit &&
            (hasPhrase(signals.headerText, labels.suggested) ||
              hasPhrase(signals.bylineText, labels.suggested)))
        );
      },
    },
    {
      key: "removeNotifications",
      stat: "other",
      matches(signals) {
        return (
          signals.isDialog &&
          (hasPhrase(signals.headerText, labels.notifications) ||
            listHasPhrase(signals.labels, labels.notifications))
        );
      },
    },
  ]);

  const markerRules = Object.freeze({
    sponsored: "removeSponsored",
    suggested: "removeSuggested",
  });

  function findMatchingRule(signals, settings) {
    if (!settings.enabled) return null;
    const markerRuleKey = markerRules[signals.facebookKind];
    if (markerRuleKey) {
      return settings[markerRuleKey]
        ? rules.find((rule) => rule.key === markerRuleKey) || null
        : null;
    }
    return rules.find((rule) => settings[rule.key] && rule.matches(signals, settings)) || null;
  }

  function markCounted(target, ruleKey) {
    if (target.dataset.fccCounted) return false;
    target.dataset.fccCounted = ruleKey;
    return true;
  }

  Object.assign(FCC, {
    collectBylineText,
    collectSignals,
    findMatchingRule,
    isContentReelLink,
    labels,
    markCounted,
    normalizeText,
    rules,
  });
})(globalThis);
