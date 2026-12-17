(function defineOutlineLabels(global) {
  "use strict";

  const { getPostLandmark } = globalThis.X_ZEN;
  const MAX_LABEL_WORDS = 5;
  const MAX_LABEL_CHARACTERS = 48;
  const ARTICLE_TITLE_SELECTORS = [
    '[data-testid="twitterArticleReadView"] h1',
    '[data-testid="twitterArticleReadView"] [role="heading"]',
    '[data-testid="articleTitle"]',
    '[data-testid="card.layoutLarge.media"] [role="heading"]',
    '[data-testid="card.layoutLarge.media"] h1',
    '[data-testid="card.layoutLarge.media"] h2',
    '[data-testid="card.layoutLarge.media"] h3'
  ];

  function normalizeLabelText(value) {
    return value?.replace(/\s+/g, " ").trim() ?? "";
  }

  function getArticleTitle(article) {
    for (const selector of ARTICLE_TITLE_SELECTORS) {
      const title = normalizeLabelText(article.querySelector(selector)?.textContent);
      if (title) return title;
    }

    const articleCard = article.querySelector(
      '[data-testid="twitterArticleReadView"], [data-testid="card.layoutLarge.media"]'
    );
    if (!articleCard) return "";

    for (const element of articleCard.querySelectorAll('[dir="auto"], [dir="ltr"]')) {
      const text = normalizeLabelText(element.textContent);
      if (
        text.length >= 8 &&
        /\s/.test(text) &&
        !/^https?:\/\//i.test(text) &&
        !/^(x|twitter)\.com$/i.test(text)
      ) return text;
    }
    return "";
  }

  function getAnchorLabel(article, anchorNumber) {
    const articleTitle = getArticleTitle(article);
    if (articleTitle) return articleTitle;

    const textElement = getPostLandmark(article, "text");
    const postText = normalizeLabelText(
      (textElement ??
        (article.getAttribute("data-href")
          ? null
          : article.querySelector('[data-testid="tweetText"]')))?.textContent
    );
    if (!postText) return `Media post ${anchorNumber}`;

    const words = postText.split(" ", MAX_LABEL_WORDS + 1);
    const firstWords = words.slice(0, MAX_LABEL_WORDS).join(" ");
    const clipped = firstWords.slice(0, MAX_LABEL_CHARACTERS).trimEnd();
    return words.length > MAX_LABEL_WORDS || firstWords.length > clipped.length
      ? `${clipped}…`
      : clipped;
  }

  global.X_ZEN_OUTLINE_LABELS = Object.freeze({ getAnchorLabel });
})(globalThis);
