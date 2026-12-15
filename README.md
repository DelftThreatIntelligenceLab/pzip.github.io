# pzip.dev website

The homepage for [pzip](../pzip) — a single, scroll-driven explainer that shows
what pzip is and *why* it compresses PCAPs smaller and faster than gzip/xz on
their own. Static, self-contained, no build step, no third-party requests
(fonts are self-hosted).

## Structure

```
website/
├── index.html              # the whole page
├── assets/
│   ├── css/style.css        # styles (TU-Delft-influenced light theme + dark scope)
│   ├── js/scope.js          # the scroll-scrubbed "capture scope" animation (canvas)
│   └── fonts/               # self-hosted Archivo + JetBrains Mono (woff2, latin)
├── CNAME                    # pzip.eu  (GitHub Pages custom domain)
├── .nojekyll                # serve files as-is
└── README.md
```

## Run it locally

Any static file server works. For example:

```sh
cd website
python3 -m http.server 8000
# then open http://127.0.0.1:8000/
```

Debug view (handy for screenshots/review): `?stage=0..5` pins any animation
stage at the top of the page; `?review=1` flattens the sticky instrument so the
whole page flows top-to-bottom. Both are inert in normal use.

## Before you publish — one thing to set

The **GitHub repository URL is a placeholder**. Every "View on GitHub" link uses
`href="https://github.com/"` and is marked `data-repo`. Replace it with the real
repo URL (three occurrences in `index.html`, plus the nav link), e.g.:

```sh
sed -i 's#https://github.com/#https://github.com/<org>/pzip#g' index.html
```

## Deploy to GitHub Pages

1. Push this `website/` folder as the site (either its own repo served from the
   root, or this folder served via *Settings → Pages → folder*).
2. In **Settings → Pages**, set the source branch/folder.
3. The `CNAME` file points the site at **pzip.eu** — add the matching DNS record
   (an `ALIAS`/`A` records to GitHub Pages IPs for the apex domain) at your
   registrar, and enable *Enforce HTTPS*.

## Notes

- All benchmark numbers on the page come from the project README and are
  reproduced as-is (one thread, best of 3, format v7). If the README numbers
  change, update the table in `index.html` and the bars in `scope.js`
  (`BARS` array) to match.
- Respects `prefers-reduced-motion`: the animation settles to static states and
  ambient drift is disabled.
