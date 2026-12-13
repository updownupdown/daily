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

## Read-aloud audio

Nothing to do. After a day file is pushed, the "Make read-aloud audio" workflow reads the newest two weeks of days aloud (Kokoro voice model, Heart voice) and redeploys the site with the audio, usually within about 10 minutes. It reads each story's title, then "From" and its source (the `src` field without its date), then `why`; then the deep dive, the drills and the words, in the tabs' order. So write `src` as "Publisher, Mon D" and keep titles as plain sentences. Don't add audio files yourself.

Pronunciation: `SAY` and `SOUNDS` in `app/speech.js` fix words the voice gets wrong. Before you push, check the day for an acronym that should be said as letters but is also an English word or reads like one (like WHO, which would be read "who"), or a name a speech voice is likely to get wrong. If one isn't in those lists, add it to `SAY` spelled out the way it should sound (for example `WHO: 'W H O'`) and push that change with the day file. Keep each entry to the word itself; change nothing else in that file.

## Limits

A day file must be under 250 KB. Aim for about 30 KB. Days are kept for one year (365 days back from the newest day), so the archive stays under about 15 MB.
