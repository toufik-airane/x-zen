![x-zen — A quieter X feed for Chrome](docs/images/x-zen.png)

**x-zen** centers your X.com feed and lets you resize post text without zooming the rest of the page. It hides promoted posts, Grok buttons, and the Chat drawer while keeping X’s search and suggestions.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/x-zen/nonemmfagigefdfmgebidhnebidanedg)** · [Run from source](#run-from-source) · Chrome 116 or later

<p align="center">
  <a href="docs/images/feed.png"><img src="docs/images/feed.png" width="69%" alt="Sample timeline with the focus timer, weather, and search on the left and a post outline on the right"></a>
  <a href="docs/images/settings.png"><img src="docs/images/settings.png" width="29%" alt="Reading settings with the right rail hidden, a 900 px feed, and 18 px post text"></a>
</p>
<p align="center"><sub>x-zen running on a sample timeline alongside its Chrome popup. Select either image to enlarge it.</sub></p>

## Make the feed yours

1. Reload X.com, then open **x-zen** from Chrome’s **Extensions** menu. Adjust **Feed width** (560–1,200 px) and **Post text size** (15–24 px). All open X tabs update immediately. Turn off **Remove right rail** to bring back news and trends.
2. Click an excerpt or article title in the outline on the right to jump to that post. On the Home timeline, click **Home** to return to the top without refreshing. Click again to load new posts.
3. Under **Focus**, choose **15**, **30**, or **45** minutes and click **Start**. The Pomodoro timer stays in sync across X tabs and reloads. Click the speaker next to **Home** to hear a singing bowl on the hour until you quit Chrome.

In windows narrower than 1,072 px, x-zen hides the timer, weather, outline, and search to leave more room for posts. Press `/` there to search from X's Explore page.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Refresh the Home feed (four-second cooldown) | `Alt` + `R` |
| Start or pause the timer | `Alt` + `P` |
| Set the timer to 15, 30, or 45 minutes | `Alt` + `1`, `Alt` + `2`, or `Alt` + `3` |

Use `Option` instead of `Alt` on macOS. Shortcuts are inactive while you type in a search field, post, or message.

## Privacy

x-zen builds the outline in your browser from short post excerpts and visible article titles. It never stores or sends X content and has no analytics or developer-operated server. Chrome can sync your reading settings.

Weather is off by default. If you choose **Share approximate location**, x-zen rounds your coordinates to two decimal places and sends them over HTTPS to Open-Meteo for the forecast and BigDataCloud for an approximate city name. x-zen never saves your coordinates. Turning weather off clears the cached result and stops updates. [Read the privacy policy](PRIVACY.md).

## Run from source

Current version: **1.3.0**. This guide shows the source version, which may be newer than the Chrome Web Store release.

Clone this repository and open `chrome://extensions`. Enable **Developer mode**, click **Load unpacked**, and select the `x-zen` folder. Reload X.com. No build step is required.

To run the checks or build the Chrome Web Store package, use **Node.js 22**:

```sh
node scripts/verify.mjs    # Run checks and tests
node scripts/package.mjs   # Create the ZIP in dist/
```

The [release workflow](.github/workflows/release.yml) publishes the ZIP and its SHA-256 checksum when you push a signed tag matching the manifest version. See the [store listing](store-assets/LISTING.md) for submission details.

[Website](https://toufik-airane.github.io/x-zen/) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
