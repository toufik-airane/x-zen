import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(
  new URL("../outline-label.js", import.meta.url),
  "utf8"
);
const context = vm.createContext({ globalThis: {} });
vm.runInContext(await readFile(new URL("../shared.js", import.meta.url), "utf8"), context);
vm.runInContext(source, context);
const { getAnchorLabel } = context.globalThis.X_ZEN_OUTLINE_LABELS;
const { getPostLandmark } = context.globalThis.X_ZEN;

function createArticle(selectors = {}, cardCandidates = [], landmarks = {}) {
  const articleCard = {
    querySelectorAll() {
      return cardCandidates.map((textContent) => ({ textContent }));
    }
  };
  const nodes = new Map(
    Object.entries(landmarks).map(([id, textContent]) => [id, { textContent }])
  );
  return {
    getAttribute(name) {
      return name === "aria-labelledby" ? [...nodes.keys()].join(" ") : null;
    },
    ownerDocument: {
      getElementById(id) {
        return nodes.get(id) ?? null;
      }
    },
    contains(element) {
      return [...nodes.values()].includes(element);
    },
    querySelector(selector) {
      if (selector.includes(",")) return cardCandidates.length ? articleCard : null;
      return selectors[selector]
        ? { textContent: selectors[selector] }
        : null;
    }
  };
}

const exampleTitle = "I'm Worried About a Prompt Injection Worm";
assert.equal(
  getAnchorLabel(
    createArticle({ '[data-testid="articleTitle"]': exampleTitle }),
    1
  ),
  exampleTitle,
  "X article labels must use the complete visible title"
);
assert.equal(
  getAnchorLabel(createArticle({}, [exampleTitle, "x.com"]), 1),
  exampleTitle,
  "article card text must provide a title fallback"
);
assert.equal(
  getAnchorLabel(
    createArticle({
      '[data-testid="tweetText"]': "One two three four five six"
    }),
    2
  ),
  "One two three four five…"
);
assert.equal(getAnchorLabel(createArticle(), 3), "Media post 3");

assert.equal(
  getAnchorLabel(
    createArticle(
      { '[data-testid="tweetText"]': "Quoted text must not replace the post" },
      [],
      {
        "post-author": "Author and handle",
        "post-text": "Current post text has six words",
        "post-counts": "100 200 300"
      }
    ),
    4
  ),
  "Current post text has six…",
  "current post labels must use their own text landmark, not author or quote text"
);
assert.equal(
  getPostLandmark(createArticle({}, [], { "post-promoted": "Ad" }), "promoted")
    .textContent,
  "Ad"
);
const missingLandmark = createArticle();
missingLandmark.getAttribute = () => "post-promoted post-text";
assert.equal(
  getPostLandmark(missingLandmark, "promoted"),
  null,
  "a promoted label token alone must not classify an organic post as an ad"
);
const outsideLandmark = createArticle({}, [], { "outside-text": "Unrelated text" });
outsideLandmark.contains = () => false;
assert.equal(
  getPostLandmark(outsideLandmark, "text"),
  null,
  "landmark references outside the post must be ignored"
);
const quoteOnlyPost = createArticle({
  '[data-testid="tweetText"]': "Text belonging to a quoted post"
});
quoteOnlyPost.getAttribute = (name) =>
  name === "data-href" ? "/author/status/123" : "post-text post-attachments";
assert.equal(
  getAnchorLabel(quoteOnlyPost, 5),
  "Media post 5",
  "a current post without its own text must not borrow quoted post text"
);

console.log("x-zen outline label tests passed.");
