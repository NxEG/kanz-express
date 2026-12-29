# RUNBOOK — kanz-express

Things that broke once and the rule that keeps them from breaking again.

## Publishing

1. **Push after the daily-refresh bot, never during it.** `scripts/push.sh` checks
   `actions/runs` for a running `daily-refresh` and waits for it.
2. **A Pages build that says `errored` is not proof the change is missing, and not proof
   it landed.** Two builds one second apart is the usual cause: our commit errors, the bot's
   next commit builds and serves. Always verify the specific change on the live site
   (`curl` the page and grep for it). If it is not there, push again, alone.
3. **Daily report carries one build line:** `build: success/errored · live verified: yes/no`.
4. After every push: `git grep -c '<<<<<<<'` must be 0 before trusting a rebase result.

## Harvest

5. **A retry is not a new day.** Failure counting is by calendar date (`day.slice(0,10)`);
   a `--retry-only` run labelled `<date>-retry` must not raise `failCount`. It did once and
   would have printed `BLOCKED CATEGORIES` after two days instead of three.
6. **Failing queries run first** on the next run, sequentially, before anything new.
7. Coverage is reported as `X/15 queries — uncovered: ...`, never as a pool number alone.

## Rejections

8. **No product is rejected silently.** `scripts/reject-log.mjs` writes one line per
   rejection to `data/rejections.jsonl`: date · id · category · rule · keyword · title.
   Manual rejections: `node scripts/reject-log.mjs <date> --manual "<reason>" <id...>`.
9. The halal screen matches inside words on purpose (fail-closed). Over-rejections
   ("Fake Tail", "Cigar Design") are accepted, but every one must be on file with its word.

## Prices

10. **A search-listing price is not a product price.** The listing shows a "from" variant.
    Prices are read off the product page with the browser (`.price-default--current` or the
    `EGP` text) and written with `priceOverride` + `priceOverrideAt` (7-day window).
11. Rolling re-check: `node scripts/recheck-pick.mjs 27` → browser pass → 
    `node scripts/apply-recheck.mjs /tmp/recheck.jsonl <date>`. Oldest `verifiedAt` first.
12. Page text `Sorry, this item's currently unavailable` means the product is gone:
    write `noLonger: true`, the page shows a warning banner and keeps the last known price
    with its date. Do not delete the page (sitemap `loc` count must stay stable).
13. When a price rises, raise `sellEstimate` to at least `price × 1.6`, or `validate` fails
    with "sell estimate below cost".

## Screenshots

14. Wait for `[data-id]` cards on the home page before shooting; a shot before the JS
    renders is an empty page.
15. Product-page thumbs load from `assets/img/t/*.webp` with `loading="eager"`; a blank
    square means a missing thumb, and `validate` fails the build on that.
