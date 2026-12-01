# TRMNL plugins

Private plugins for [TRMNL](https://trmnl.com) e-ink displays. Each one runs entirely on TRMNL, so there's nothing to host.

| Plugin | What it shows |
|---|---|
| [NYT Top Stories](plugins/nyt-top-stories) | The biggest New York Times stories, one line per event, with no duplicates or analysis pieces |

## Installing a plugin

You need private plugins enabled on your TRMNL account (the Developer add-on or a BYOD license).

1. Build the plugin's ZIP, or grab the files from its `src/` folder:

   ```sh
   scripts/build-zip.sh nyt-top-stories    # → dist/nyt-top-stories.zip
   ```

2. In TRMNL, go to [Plugins → Private Plugin](https://trmnl.com/plugin_settings?keyname=private_plugin) and click **Import new**. Pick the ZIP. TRMNL creates the plugin, including its Serverless script, and adds it to your playlist.
3. Check the plugin's preview, then put it in a playlist or mashup.

Each plugin's README covers anything specific to it.

## Layout

```
plugins/<name>/
  src/              what TRMNL runs (this is trmnlp's layout)
    settings.yml    strategy, polling URL, refresh rate
    transform.js    Serverless script (optional)
    full.liquid  half_horizontal.liquid  half_vertical.liquid  quadrant.liquid
  test/*.test.js    run by `npm test`
  .trmnlp.yml       local preview settings
  README.md
scripts/build-zip.sh  builds an importable ZIP for one plugin
```

## Development

Needs Node 20 or later (TRMNL's Serverless tab runs Node 20). There are no dependencies.

```sh
npm test                               # every plugin's tests
scripts/build-zip.sh <plugin>          # ZIP to import into TRMNL
```

To preview layouts locally with live data, run [trmnlp](https://github.com/usetrmnl/trmnlp) from inside a plugin's folder (`trmnlp serve`). It renders every layout and runs the Serverless script.

Tests should use made-up data rather than saved copies of a third-party feed, so they stay stable and the repo doesn't redistribute anyone's content.

### Adding a plugin

1. Make `plugins/<name>/` with a `src/settings.yml`, the layouts you need, and a `README.md`.
2. Put any logic in `src/transform.js`. It must be one self-contained file that defines `async function run(input)`. Export it for tests with `if (typeof module !== "undefined") module.exports = { run }`.
3. Add tests in `plugins/<name>/test/` and a row to the table above.

### GitHub Sync

If you connect TRMNL's GitHub Sync to this repo, give each plugin its folder in the **Folder in the repository** field (e.g. `plugins/nyt-top-stories`). Never leave it blank: that makes TRMNL claim the repo root and write its own README there. Sync also commits every time you click Save in TRMNL, so it's simpler to edit here and import the ZIP.

## Not affiliated

These are unofficial plugins, not affiliated with or endorsed by TRMNL or the services they display.

## License

[MIT](LICENSE)
