# Scouting tools

Match and pit scouting forms by FRC team 4564, Orange Chaos, for the 2025 (REEFSCAPE) and 2026 (REBUILT) games.

It is a set of plain web pages. It has no server, login or build step, and doesn't depend on any other website. Scouters fill in a form, then save a `.psv` file to load into the team's offline server. A QR code of the same data is the backup.

Entries stay on the device until the scouter saves or copies them. Closing or reloading the page loses an unsaved entry.

## Use it

Download the repository (**Code > Download ZIP**), unzip it, and open `index.html`, then pick the season and form. It works without internet.

To give scouters a link instead, put these files on any static web host.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Links to each season's forms |
| `2025/`, `2026/` | One folder per season: the match form (`index.html`), the pit form (`pit.html`) and the questions on each (`questions/`) |
| `resources/` | The form code, styling, fonts and QR code library that every season shares |
| `VERSION`, `CHANGELOG.md` | The current version, and what changed in each one |
| `release.sh` | Makes a new version |
| `docs/Configuration.md` | How to write each type of question |

## Change the questions

Edit the files in that season's `questions/` folder, then reload the page.

Each question is one column in the export, in the order it appears. Adding, removing or moving a question changes the columns, so update the import on the offline server too.

## Add a season

Copy the newest season folder, rename it to the year, and edit its `questions/`. Then add its links to `index.html`.

## Versions

The version is at the bottom of every page, so you can check which copy a device has. `CHANGELOG.md` says what changed and whether the export columns did.

| Change | Example |
| --- | --- |
| An existing season's export columns change | 1.0.0 to 2.0.0 |
| A new season or feature | 1.0.0 to 1.1.0 |
| A fix that leaves the columns alone | 1.0.0 to 1.0.1 |

To release a version, add a `## 1.1.0` entry at the top of `CHANGELOG.md`, then run:

```bash
git add .
git commit -m "Add 2027 questions"
bash release.sh 1.1.0
git push --follow-tags
```

`release.sh` updates the version everywhere, commits it and adds the tag `v1.1.0`. Don't change `VERSION` or `resources/js/version.js` by hand.

## Turn on team lookups

This is optional and off. Put a read-only key from your [Blue Alliance account page](https://www.thebluealliance.com/account) in `TBA_KEY` in `resources/js/TBAInterface.js`. The match form then fills in team numbers from the schedule when it's online. Anyone who can open the page or see this repository can read the key.

## License

GPL v3, see `LICENSE`. Modified from [ScoutingPASS](https://github.com/PWNAGERobotics/ScoutingPASS) by FRC team 2451, PWNAGE. Modified by team 4564 in 2026: the form code and design were rewritten, and Google Sheets support and visitor tracking were removed.
