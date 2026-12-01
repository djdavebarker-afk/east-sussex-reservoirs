# Sussex Water: reservoir dashboard

A free, static GitHub Pages dashboard for six major East Sussex and nearby reservoirs. Uses Python's standard library to collect public supplier readings and vanilla HTML/CSS/JavaScript to display them. No API keys, paid hosting, database or external browser libraries.

## Publish in your repository

1. Upload the contents of this project to the root of `djdavebarker-afk/east-sussex-reservoirs`, preserving folders. Include the hidden `.github` folder. Do not upload the ZIP itself or put everything inside an extra enclosing folder.
2. Open **Settings → Pages → Build and deployment → Source**, and choose **GitHub Actions**.
3. Open **Actions → Update reservoir readings → Run workflow → Run workflow**. If asked to enable workflows, enable them first. The updater commits readings and triggers the publishing workflow when it finishes.
4. Wait for **Publish dashboard** to finish. Its deployment summary contains the live URL: https://djdavebarker-afk.github.io/east-sussex-reservoirs/
5. Check the published page's collection date and the six source links. The initial seeded data is real, collected during preparation; it is not proof the schedule is enabled.

If GitHub refuses the data commit, check **Settings → Actions → General → Workflow permissions** and allow read and write permissions (subject to account policy). If Pages is not ready, run **Publish dashboard** manually after choosing GitHub Actions in Pages settings.

GitHub's web uploader ignores dotfiles in some file pickers. Show hidden files (macOS: Command+Shift+Period; Windows: View → Show → Hidden items). Verify both `.github/workflows/update.yml` and `.github/workflows/pages.yml` exist after upload. Alternatively, use **Add file → Create new file**, enter each full path and paste the corresponding YAML file.

## Updates and maintenance

- Collector runs at 06:23 and 18:23 UTC (07:23 and 19:23 UK time during summer). GitHub schedules are best effort and may be delayed or dropped. The browser reloads saved JSON every five minutes while open.
- The scheduled workflow runs on `main`. Each run commits its collection timestamp and any new or revised readings. No personal access token is used; the workflow's scoped `GITHUB_TOKEN` writes to this repository.
- Publishing uses a separate `workflow_run` trigger because pushes made with `GITHUB_TOKEN` do not trigger normal push workflows. Publishing after a partial failure makes the failure status visible.
- Data collection failures retain previous valid records, update the error state and fail the Actions run after saving. Enable GitHub Actions email notifications in your account's notification settings to see failures. Review the Actions tab periodically; schedules may be disabled after 60 days without repository activity.
- The page warns when collection is over 36 hours late. Weekly readings are labelled older after 14 days; the periodic Southern Water dataset after 45 days. These thresholds describe freshness, not water scarcity or drought.
- Keep this repository public and use standard runners to retain free hosting/compute. Deployment artifacts use a one-day retention. No custom domain is necessary.

## Data sources and limits

- **South East Water:** https://www.southeastwater.co.uk/about/locations/reservoir-levels/ — Arlington and Ardingly. Dated weekly percentages extracted from the supplier's text. The parser fails closed if that wording changes. History accumulates from first collection; we do not manufacture earlier figures. Figures attributed to South East Water; no open-data licence is asserted for this webpage.
- **Southern Water:** https://www.arcgis.com/home/item.html?id=e1c32be0b2364924b24403e80f95904d — Bewl, Darwell, Powdermill, Weirwood. Southern Water's “Monthly Reservoir Levels 2002 to Present” public dataset. Attribution: Southern Water, CC BY as recorded in item metadata (licence version not specified). Fetches the most recent two years using paginated queries and preserves already collected history. The dataset contains dated measurements, but publication may lag. Only CURRENT_PERCENTAGE is populated; null capacities are not guessed.
- The initial collection found South East Water readings dated 29 November 2026 and Southern Water readings dated 2 November 2026. Always inspect the measurement dates, not just last checked.
- The dashboard transforms source records into dated percentage histories and charts. It is independent of the operators. Source data can be corrected; matching-date corrections replace previous values on the next successful collection.
- Six major reservoirs are included for local and regional context. This is not a complete register of private reservoirs or treated-water service tanks. Nearby reservoirs do not imply a current direct supply connection to every East Sussex household.
- Percentages use each supplier's own definition. No regional average or inferred drought status is calculated. Follow supplier advice for restrictions and operational status.

## Development

```sh
python -m unittest discover -s tests
python scripts/update_data.py
python -m http.server 3000 --directory docs
```

Open localhost port 3000. The collector returns a non-zero status if a source fails, while preserving data and recording the error. No dependencies are required beyond Python 3.10+ for collection and a modern browser. JavaScript syntax can be checked with `node --check docs/app.js`.
