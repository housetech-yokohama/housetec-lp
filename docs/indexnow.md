# Published-page update notifications

The `Notify search engines of published updates` workflow runs for pushes to `main`. It uses IndexNow to notify participating search engines (including Bing); this does not submit URLs to Google.

The script compares the previous and new HTML, including canonical and indexing directives, including JSON-LD and homepage component data. Cosmetic CSS, ordinary JavaScript, comments, whitespace-only changes and JSON-LD dateModified-only edits are ignored. Only new or changed, indexable HTML pages with a matching canonical URL on `housetec-lp.vercel.app` and a sitemap entry are eligible. It does not backfill old updates. Deleted, redirected, noindex and unlisted pages are outside this workflow's scope.

Before submitting, the script checks the public verification file and waits for each live page's content fingerprint to match the commit. An unavailable or superseded deployment fails without sending a notification. Review a failed run if a later deployment overtakes it; do not repeatedly resubmit unchanged URLs.

The workflow uses read-only repository access, pinned official GitHub actions, Node 24 and no npm dependencies. No account API key or extra secret is needed. The IndexNow verification value is intentionally hosted in the public root text file configured by `INDEXNOW_KEY_FILE`.

Tests: `node --test scripts/indexnow.test.mjs`

The notification step records the exact URL list and HTTP status in the Actions summary. HTTP 200 means received; HTTP 202 means received with key validation pending. Neither confirms crawling, indexing, ranking or traffic. A rejected request (including 429) fails without an automatic POST retry.

Reference: https://www.indexnow.org/documentation and https://www.indexnow.org/faq
