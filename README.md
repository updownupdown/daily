# Daily

A calm daily news brief, built as an installable web app.

- **Today:** the main stories, with a short note on why each matters.
- **Deep dive:** one story in its longer history.
- **Mind, Words, Tech, Ideas:** one concept to learn from the day's news in psychology, etymology, technology and philosophy.
- **Archive:** every day for the past year, searchable.

Live at https://updownupdown.github.io/daily/

New days are published by adding one file to `days/`. See [docs/FORMAT.md](docs/FORMAT.md).

## Local preview

```
node scripts/build-site.mjs
python3 -m http.server -d _site 8080
```

Fonts: Outfit and Newsreader, under the SIL Open Font License (see `fonts/`).
