# Day file format

Each day is one file: `days/YYYY-MM-DD.json` (the date in Toronto time). It should be live by 5 AM Toronto time: the app shows "Today's brief isn't in yet" after 5 AM until it is. Nothing else needs to change to publish a day. The archive list, the app version and the site are rebuilt on every push.

## Publishing a new day

1. Write `days/YYYY-MM-DD.json` in the format below.
2. Run `node scripts/check-day.mjs days/YYYY-MM-DD.json`. It checks the file and deletes day files more than a year older than the newest day. Fix any problem it prints before going on.
3. Commit and push to `main`:

   ```
   git add -A days
   git commit -m "Daily brief for YYYY-MM-DD"
   git push origin main
   ```

The deploy workflow then builds and publishes the site, usually within a minute or two.

## Fields

Top level:

| Field | Required | What it is |
|---|---|---|
| `date` | yes | `YYYY-MM-DD`, matching the file name |
| `refreshed` | yes | One line saying when the brief was made, in Toronto time |
| `stories` | yes | 3 to 9 news stories, top story first |
| `deep` | no | The daily deep dive |
| `learn` | no | Concept drills: any of `mind`, `tech`, `ideas` |
| `words` | no | Words with their meaning and origin |

A tab only shows when its content is present.

### `stories[]`

```json
{ "kind": "World", "top": true, "title": "...", "why": "...", "src": "Publisher, Dec 9", "url": "https://..." }
```

`kind` is the section label (World, Canada, AI and being human, Mind and society, Science and space). `top` marks the top story. `why` is two to four plain sentences on why it matters. `url` must be https.

### `deep`

```json
{
  "kind": "Today's deep dive · ...",
  "title": "...",
  "lede": "...",
  "timeline": [ { "y": "1859", "t": "...", "s": "optional aside", "now": false } ],
  "sections": [ { "h": "Heading", "p": ["paragraph", "paragraph"] } ],
  "watch": ["optional things to watch"],
  "read": "optional 'how to read it' paragraph",
  "sources": [ { "n": "Name", "u": "https://..." } ],
  "note": "optional note on sources"
}
```

### `learn.mind`, `learn.tech`, `learn.ideas`

Mind is psychology, Tech is technical and technological, Ideas is conceptual and philosophical. Each teaches one concept tied to a story of the day.

```json
{
  "concept": "Orthosomnia",
  "story": "the history of sleep",
  "oneline": "The concept in one or two sentences.",
  "factsTitle": "optional heading for facts",
  "facts": [ { "k": "Label", "v": "Value" } ],
  "sections": [ { "h": "Heading", "p": ["paragraph"] } ],
  "terms": [ { "t": "Term", "d": "Plain definition" } ],
  "think": "optional question to sit with",
  "further": { "n": "Name", "u": "https://...", "why": "optional" },
  "sources": [ { "n": "Name", "u": "https://..." } ],
  "note": "optional note on sources"
}
```

### `words[]`

```json
{ "w": "anomaly", "pos": "noun", "story": "November's 2°C record", "sense": "...", "ety": "...", "hist": "optional" }
```

## Limits

A day file must be under 250 KB. Aim for about 30 KB. Days are kept for one year (365 days back from the newest day), so the archive stays under about 15 MB.
