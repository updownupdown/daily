# Day file format

Each day is one file: `days/YYYY-MM-DD.json` (the date in Toronto time). The archive list, the app version and the site are rebuilt on every push.

## How a day is made (from Dec 15, 2026)

The "Morning news" workflow (`.github/workflows/morning.yml`) runs `scripts/wire/make-day.mjs` at 6 AM Toronto time. No AI model is involved, so it costs nothing. It:

1. Reads the RSS feeds in `scripts/wire/feeds.json` (the last 30 hours), groups headlines about the same story and ranks them by how many outlets carry them.
2. Adds Wikipedia background to each story, from Wikipedia's "In the news" and a search on the headline's names, and takes "On this day" from Wikipedia's daily feed.
3. Picks one card from each concept deck in `decks/` (Mind, Tech, Ideas). A card that today's background articles link to comes first; otherwise the next card in the deck. No card repeats within a year.
4. Picks up to three rarer headline words found in Etymon's word list, with their histories.
5. Writes the day file (`"v": 2`), checks it with `scripts/check-day.mjs`, commits it and publishes the site.

It runs at both 10:00 and 11:00 UTC so it lands at 6 AM in summer and winter time, and does nothing if the day already exists. To make a day by hand, run the workflow from the Actions tab with "force" ticked.

The decks are built once by the "Build concept decks" workflow (`scripts/wire/build-decks.mjs`) from Wikipedia list articles. Run it again to refresh them; the order is kept stable.

Read-aloud on these days uses the phone's own voice. Days before Dec 15, 2026 keep their recordings.

## Older days (Dec 7 to 14, 2026)

The fields below describe the written briefs of the first week. The app still shows them; new days don't use them.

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
| `weather` | no | Today's weather explainer for Kitchener (see below) |
| `wiki` | no | Words and concepts to link to Wikipedia (see below) |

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

### `weather`

The app draws the forecast itself from Open-Meteo, live, all day, so the day file holds no forecast numbers. It only adds one short explainer: the most unusual thing about today's weather in Kitchener, Ontario, and the idea behind it. Examples: a warm sector ahead of a low, lake-effect snow, a temperature inversion, freezing rain, fog after a clear night, a big pressure drop, humidex, wind chill, El Niño's effect on the season.

How to pick it:

1. Read today's forecast for Kitchener-Waterloo from Environment Canada: https://weather.gc.ca/en/location/index.html?coords=43.46%2C-80.6 (the hourly page is https://weather.gc.ca/en/forecast/hourly/index.html?coords=43.46%2C-80.6). Open-Meteo's own forecast is fine too, if you can reach it.
2. Find the one data point that stands out most: far from normal for the date, a sharp change through the day, an unusual kind of precipitation, strong gusts, fog, a large humidex or wind chill, or a notable pattern in the coming days.
3. Explain the weather concept behind it in plain words. Use only numbers the forecast gives, in Celsius and km/h. Don't invent a normal or a record; if you give one, say where it comes from or keep it approximate ("usually near 0°").

```json
"weather": {
  "place": "Kitchener, Ontario",
  "title": "The warm sector",
  "basis": "One line: the data point, e.g. A high of 8° on a southwest wind gusting to 50 km/h.",
  "text": ["First paragraph: what the concept is and why it's happening today.", "Optional second paragraph.", "Optional third: what comes next."],
  "source": { "n": "Environment Canada, Waterloo forecast", "u": "https://weather.gc.ca/en/location/index.html?coords=43.46%2C-80.6" }
}
```

`text` has 1 to 4 short paragraphs (aim for 2 or 3, about 120 words in all). The app shows the first one and a Read more for the rest. `basis` and `source` are optional.

### `wiki`

A short list of the day's harder words and named concepts, each tied to its English Wikipedia article. The app finds the first use of each in the day's text, gives it a dotted underline, and opens the article in a panel when tapped. The article is read live from Wikipedia, so this list is all the brief has to write.

```json
"wiki": [
  { "t": "Goodhart's law", "w": "Goodhart's law" },
  { "t": "public keys", "w": "Public-key cryptography" },
  { "t": "AfD", "w": "Alternative for Germany" }
]
```

- `t` is the words exactly as they appear in the day's text (a story, the deep dive, a drill or a word entry). A trailing "s" or "es" also matches. Lower-case terms match any case; a term with a capital letter must match its case exactly, so "Lean" won't link "lean".
- `w` is the article's exact title on en.wikipedia.org. Use only a title you're sure exists; a redirect title is fine.
- Pick 6 to 12: named concepts, theories, effects and laws (Goodhart's law, the security dilemma), technical terms, places and institutions a curious reader might not know, and uncommon words. Skip everyday words and anything the text already explains in full.
- One entry per article, and at most 25.

## Read-aloud audio (older days)

The first week's days have recordings made with the Kokoro voice model. No new recordings are made. `SAY` in `app/speech.js` still fixes words the phone's voice gets wrong.

## Limits

A day file must be under 250 KB. Aim for about 30 KB. Days are kept for one year (365 days back from the newest day), so the archive stays under about 15 MB.
