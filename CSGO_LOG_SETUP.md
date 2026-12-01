# CS:GO Live Log Tracking

The tracker is split into three layers so it can grow into a desktop app or hosted website later:

1. **Data source** — `server/csgoLogService.js` reads the local CS:GO log and `src/services/csgoLogClient.js` talks to it.
2. **Stat engine** — `src/utils/csgoLogParser.js` converts log events into match statistics.
3. **UI** — the React pages display and save those statistics.

The current local development version uses Vite as the local bridge to the Steam log folder. A future desktop companion can expose the same data-source API without changing the stat engine or most of the React UI.

## Tracked statistics

- K / A / D
- ADR
- KAST
- Opening kills and opening deaths
- 2K / 3K / 4K / 5K rounds
- Clutch attempts and clutch wins
- Trade kills and traded deaths
- CT/T K/A/D and ADR splits
- Weapon kills
- Round-by-round kill feed

## 1. Enable the CS:GO server log

A ready-made config is in `public/ai_stats.cfg`.

Copy it to the game's `csgo/cfg` folder, then run this in the CS:GO developer console:

```cfg
exec ai_stats
```

The important commands are:

```cfg
log on
sv_logfile 1
sv_logecho 1
sv_logflush 1
mp_logdetail 1
```

`mp_logdetail 1` is required for enemy damage events.

## 2. Start the tracker

From the project folder:

```bash
npm install
npm run dev
```

Keep that terminal open and open the Local URL printed by Vite.

## 3. Automatic local tracking

On the **Live Match** page, the app now tries to find the CS:GO log folder automatically. On the computer this version was tested for, that folder is:

```text
C:\Program Files (x86)\Steam\steamapps\common\csgo legacy\csgo\logs
```

The local reader:

- finds the newest `.log` file,
- watches for file changes,
- notifies the React app,
- reparses the current match automatically.

You no longer need to copy the file to Documents or use the browser file picker for normal live tracking.

If automatic detection fails, open **Log Folder** on the Live Match page, paste the full logs-folder path, and click **Save Folder**. The custom path is stored only in `.csgo-tracker.local.json` on that computer and is ignored by Git.

## Import Snapshot

**Import Snapshot** remains available as a debugging/post-match option. It reads a chosen log one time and pauses automatic local tracking until you press **Resume Tracking**.

This is also the fallback mode for a normal hosted/static website that does not have a local companion running.

## ADR calculation

The server log's `(damage "...")` field can contain overkill damage. For example, a weapon may report 34 damage even if the victim only had 13 HP remaining.

The tracker therefore:

1. starts each player's round HP at 100,
2. tracks the victim's remaining `health` from damage events,
3. caps each hit at the HP the victim actually had left,
4. counts only enemy HP removed,
5. finalizes that damage at `Round_End`,
6. divides completed damage by completed rounds.

This prevents overkill damage from inflating ADR and prevents ADR from dropping merely because a new round has started before any damage has been dealt.

## Player names

The names entered in match setup must match the player/bot names written in the CS:GO log. Matching is case-insensitive.

The Live Match page shows **Players matched X/10** to make name mismatches easier to diagnose.

## Assists

The text log usually includes explicit `assisted killing` lines, and the parser also has damage information available for assist attribution. Flash assists are not tracked by this text-log version.

## Trades

A kill is marked as a trade when a player kills the enemy who killed their teammate within the previous 5 seconds.

## KAST

A completed round counts toward KAST when the player:

- gets a kill,
- gets an assist,
- survives, or
- is traded after dying.

## Clutches

A clutch attempt starts when a player becomes the only living member of their team while at least one opponent remains. It is recorded as a win when that player's team wins the round and the player survives.

## Round navigation

On Live Match:

- **Previous** moves to an earlier recorded round.
- **Next** moves forward through already-recorded rounds.
- If you are browsing an older round while the log continues updating, the tracker keeps you on that round instead of forcing you back to the newest round.
- **Delete Current Round** is now under **Match Tools** rather than beside the round navigation buttons.


## Round-end event handling

The parser keeps a round open for player events after `Round_End` until the next `Round_Start`. This is intentional because CS:GO can log a legitimate final kill after the round result. That kill still belongs to the previous round and counts toward multi-kills/aces.

## Live round navigation

Using Previous or Next switches the page into manual browsing mode so incoming log updates do not jump the selected round. Use **Go to Live Round** to resume following the newest round automatically.


## v4 behavior

- **Next/Previous round browsing:** each click moves exactly one round. Manual browsing stays on the selected round until you choose **Go to Live Round**.
- **Round History colors:** blue means a **CT-side win** and orange means a **T-side win**, regardless of which named team is on that side after halftime.
- **Round History dropdown:** the Match Summary keeps round-by-round details collapsed until you open **Round History**.
- **Tournament match Stats:** opening Stats from a live tournament match now returns to the live match, not directly to the tournament bracket.
- **Automatic match end:** when the live log adds a `Game Over:` event, the tracker waits briefly for late post-round events, saves the final state, and ends the match automatically.

## Debug panel

The Live Match page now has an expandable **Parser Status / Debug** section. It reports player matching, rounds started/completed, winner detection, kill/damage/assist events, bomb events, unknown names, and parser warnings. If a score or round ever looks wrong, open this panel first.
