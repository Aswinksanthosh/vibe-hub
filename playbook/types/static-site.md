# Playbook: static site (phone web page)

Choose this when the project is a page or small app that runs in the browser with no server of its own.

## Shape
- One `index.html` with its CSS and JavaScript (or a few plain files). No build step. No npm packages unless the owner approves.
- Hosting: GitHub Pages from `main`. Push to `main` and the site updates.
- Optional: installable web app (`manifest.webmanifest` + a service worker) for offline use.

## Rules
- Text goes in with `textContent`, never raw HTML from outside. No inline event handlers if the page can avoid them.
- Data kept in the browser (`localStorage`) is NOT a backup: add a "copy / export" button and say so on the page.
- Do not rely on a CDN for something essential (a CSS framework from the internet fails offline). Copy the file into the repo when it matters.
- Every checkbox, button and input has a unique `id` and a readable label.
- Accessibility: names on icon buttons, visible focus, enough contrast, animations respect "reduce motion", big tap targets.
- If it uses Firebase or another cloud service: the web config is public by design, so protection comes from the **security rules**. Write them, test them, and keep real secrets out of the repo.

## Run and test
- Open `index.html` in a browser, or serve the folder (`python -m http.server`) when a service worker or `fetch` of a local file is involved.
- Test on a real phone (Android and iPhone), not only a desktop browser. Reload, check data stays, check offline.
- If there is logic in JavaScript (dates, maths), put it in its own file and test it with `node --test`.

## Pitfalls seen before
- One huge `index.html`: do not refactor it all at once; pull pieces out only when you touch them anyway.
- A page that works only when the data file loads: serve it over http, not `file://`.
- Prices, rules and opening hours in guides go stale: write the date next to them.
