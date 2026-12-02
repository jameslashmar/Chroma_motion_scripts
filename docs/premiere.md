# Premiere Pro

## Chroma Relinker

A panel that finds every offline clip in the open project and relinks them all at once from a
folder you choose. It's a simpler version of the relinker in [Gulp](https://aescripts.com/gulp/),
the After Effects shot builder.

### Using it

1. Open **Window ▸ Extensions ▸ Chroma Relinker**. It scans the project when it opens. Press
   **Scan project** to scan again.
2. Click **Choose search folder…** and pick the folder the files are in now. The panel searches
   everything below it and proposes a match for each offline item.
3. Check the matches and untick any you don't want.
4. Press **Relink N items**. The panel then scans again, so anything still offline stays in the list.

**Depth** limits how many folder levels below the search folder it looks. It stops after 50,000
files and tells you so, so pick a folder close to the media rather than a whole drive.

### How it matches

For each offline item it tries these tests in order and uses the first one that finds anything:

| Tag | Match |
|---|---|
| (none) | The same file name |
| `ci` | The same file name, ignoring upper and lower case |
| `sequence` | The same image sequence with different frame numbers (`shot.0001.exr` → `shot.1001.exr`). It links to the first frame |
| `stem` | The same name with another media extension: a re-export as `.mov` instead of `.mp4`. Shown in amber, so check it |

When two files tie, the one whose parent folder has the same name as the old parent folder wins.
If it's still a tie, the row gets a menu and you pick. The panel never guesses silently.

**Choose file…** on any row lets you pick the replacement yourself. It can have any name.

### Things to know

- Premiere has **no single undo** for a script relink. Save the project first, or use
  **File ▸ Revert** if a batch goes wrong.
- If Premiere says the new file differs from the old one (a different length, frame rate or
  format), the panel relinks it anyway and lists it in amber in the log. Check those clips in the
  timeline.
- Merged clips, multicam sources and synthetic media (bars, colour mattes) can't be relinked by a
  script. Their rows say so.
- Relinking image sequences hasn't been tested much yet. Check the first one you do.

### Installing

**Windows:** run `pwsh -NoProfile -File premiere/install-relinker.ps1` from the repo, then restart
Premiere. The script copies `premiere/ChromaRelinker` to `%APPDATA%\Adobe\CEP\extensions\` and
turns on `PlayerDebugMode`, which Premiere needs before it loads an unsigned panel.

**macOS:** copy `premiere/ChromaRelinker` to
`~/Library/Application Support/Adobe/CEP/extensions/london.chroma.relinker`, then run
`defaults write com.adobe.CSXS.12 PlayerDebugMode 1` (and the same for `CSXS.11`) and restart
Premiere.

Written against Premiere Pro 2026 (CEP, ExtendScript). The matching is plain JavaScript with tests:
`node premiere/ChromaRelinker/test/match.test.js`.
