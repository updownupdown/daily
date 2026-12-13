# Daily

A calm daily news brief, built as an installable web app.

- **Today:** the main stories, with a short note on why each matters.
- **Deep dive:** one story in its longer history.
- **Mind, Words, Tech, Ideas:** one concept to learn from the day's news in psychology, etymology, technology and philosophy.
- **Archive:** every day for the past year, searchable.

Live at https://updownupdown.github.io/daily/

A new day is published each morning by 5 AM Toronto time, by adding one file to `days/`. The app checks for it, and for a newer app version, each time it opens. See [docs/FORMAT.md](docs/FORMAT.md).

## Local preview

```
node scripts/build-site.mjs
python3 -m http.server -d _site 8080
```

Fonts: Outfit and Newsreader, under the SIL Open Font License (see `fonts/`).
