# Daily

A calm daily news reader, built as an installable web app. It costs nothing to run: a GitHub Actions job gathers each morning's news at 6 AM Toronto time, with no AI writing.

- **News:** headlines from the Globe and Mail, Global News, BBC, NPR, Al Jazeera, Deutsche Welle, France 24, Ars Technica, The Verge and ScienceDaily, grouped by story and ranked by how many outlets carry it, in Top, World, Canada, Tech and Science. Each story opens to every outlet's headline and Wikipedia background.
- **Mind, Tech, Ideas:** one Wikipedia concept a day from each of three year-long decks (`decks/`).
- **Words:** rarer words from the headlines, with their histories from [Etymon](https://updownupdown.github.io/etymon/).
- **On this day,** from Wikipedia.
- **Archive:** every day for the past year, searchable. Days before Dec 15, 2026 are the older written briefs.

Live at https://updownupdown.github.io/daily/

See [docs/FORMAT.md](docs/FORMAT.md) for how a day is made.

## Local preview

```
node scripts/build-site.mjs
python3 -m http.server -d _site 8080
```

Fonts: Outfit and Newsreader, under the SIL Open Font License (see `fonts/`).
