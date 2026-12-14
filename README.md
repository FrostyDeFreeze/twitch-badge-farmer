# Badge Farmer

Collects global Twitch badges that are awarded for watching streams.

[Русская версия](README.ru.md)

[Updates and release news](https://t.me/badge_farmer)

The program uses Twitch's internal API and the TV app client. Twitch does not officially support this, so use it at your own risk.

## Installation

Download a ready-to-run version from [Releases](https://github.com/FrostyDeFreeze/twitch-badge-farmer/releases).

Open the latest release and download the file for your system from **Assets**. A single file is enough: there is nothing to install or extract.

| System                   | File                         |
| ------------------------ | ---------------------------- |
| Windows x64              | badge-farmer-windows-x64.exe |
| Linux x64                | badge-farmer-linux-x64       |
| macOS with Apple Silicon | badge-farmer-macos-arm64     |
| macOS with an Intel chip | badge-farmer-macos-x64       |

Put the file in its own folder: the program keeps its settings next to it. You can rename it, for example to `badge-farmer.exe` as in the examples below; updates keep working under any name.

On Linux and macOS, make the downloaded file executable once: `chmod +x badge-farmer-linux-x64` (or the macOS file name).

The release also has archives (`badge-farmer-vX.Y.Z-<system>.zip` / `.tar.gz`) with the same program, already named `badge-farmer.exe` / `badge-farmer` and executable, plus [README-EN.txt](README-EN.txt), a short guide you can open in Notepad.

If no release is available yet, follow [Manual installation](#manual-installation).

### Set up your Twitch account

Double-click the program (on Linux, run it in a terminal, for example `./badge-farmer-linux-x64`). A menu opens:

```
[1] Collect all available badges
[2] Available badges
[3] Sign in to Twitch
[4] Sign out
[5] Русский
[6] Check for updates
[7] Badges in the browser, with pictures
[8] Select and collect one badge
[0] Exit
```

If Windows shows "Windows protected your PC", choose **More info → Run anyway**. If macOS refuses to open the program, open **System Settings → Privacy & Security** and choose **Open Anyway**.

Type `3` and press **Enter**, then:

1. Sign in to the Twitch account you want to use in the browser window that opens.
2. Complete the authorization on Twitch. If prompted, enter the activation code shown in the program window.
3. Return to the program window and wait for the `Config saved` message.

If the browser does not open, use the activation link printed in the program window.

From a terminal, `.\badge-farmer.exe --gen-token` does the same.

The program creates `config.json` with your account details and token, so you do not need to fill in any fields yourself.

Keep `config.json` private, since it contains your access token.

### About the TV token

Badge Farmer uses a **Twitch TV-app OAuth token** obtained through device authorization.

The `--gen-token` command generates this type of token automatically.

For manual generation, follow this [device authorization example](https://github.com/rdavydov/Twitch-Channel-Points-Miner-v2/issues/94#issuecomment-1360683876).

Use the TV Client ID from `config.example.json` in the source files and leave the `scopes` parameter empty to match `--gen-token`.

### Updating

From version 1.4.0 on, the program checks for a new release when the menu opens and offers to install it. Answer `y`: it downloads the executable for your system, checks it against the release's `SHA256SUMS`, replaces itself and restarts in the same window. Menu item `6` checks again at any time. The previous executable stays next to it with `.old` added to its name until the next launch.

On a server, `--start` only logs that a new version is available; run `.\badge-farmer.exe --update`, then restart the service. The program needs write access to its own folder to update itself.

To update by hand, stop the program and replace the executable with the new one.

Keep your existing `config.json` in the same folder as the new executable, or copy it there if you extract the update into a new folder.

You can reuse this file after an update without generating a new token, as long as the token is still valid.

You can also keep `config.json.state.json`, which stores pauses and daily progress between launches. It is optional: without it the program rebuilds everything from Twitch.

If Twitch later rejects your authorization, choose `3` in the menu (or run `--gen-token`) again and sign in with the same account.

## Manual installation

Use this method if you want to run the program from its source files.

1. Install [Bun](https://bun.sh/docs/installation) 1.4.3 or newer.
2. Open the [repository](https://github.com/FrostyDeFreeze/twitch-badge-farmer), choose **Code → Download ZIP** and extract it.
3. Open a terminal in the extracted project folder and install the dependencies:

```sh
bun install --frozen-lockfile
```

If you already have `config.json`, copy it into the project folder.

Otherwise, create it by running this command and following the Twitch authorization steps above.

```sh
bun run gen-token
```

Open the menu with `bun run start`, or list available badges with `bun run list`.

To use the CLI options below, add them to the start command, for example `bun run start --debug` or `bun run start --config account.json`.

## Usage

Double-click the program and choose a menu item by its number:

- `1` collects all available badges until you press **Ctrl+C**, then returns to the menu; keep the window open while collecting
- `2` lists available badges and the progress Twitch reports for each, without watching, then the badges that start later
- `3` signs in; when you are already signed in, it asks first and revokes the old token
- `4` signs out: the token is revoked at Twitch and removed from `config.json`
- `5` switches the language and saves it
- `6` checks for a new version and installs it after you confirm
- `7` saves `badges.html` next to the program and opens it. Each available badge has its picture, Twitch's description, progress, next window, event end, categories and channel links. Below are the badges that start later, the ones that are not collected (grouped by reason) and the ones you already have
- `8` lists available badges and lets you choose one to collect; the collector focuses on that badge instead of switching to others
- `0` closes the program

To switch accounts, sign out with `4`, then sign in with `3`.

The menu keeps `config.json` next to the executable.

### Command line

Run commands from the folder containing the program and your `config.json`.

Without a mode the program opens the menu; use `--start` to collect right away:

```powershell
.\badge-farmer.exe --start
```

On Linux or macOS:

```sh
./badge-farmer --start
```

To see available badges without starting a viewing session, add `--list`:

```powershell
.\badge-farmer.exe --list
```

On Linux or macOS, use `./badge-farmer` in place of `.\badge-farmer.exe` in the examples.

| Option                  | What it does                                               |
| ----------------------- | ---------------------------------------------------------- |
| No option               | Open the menu; without a console window, collect badges    |
| `--start`               | Keep collecting badges and checking for new ones           |
| `--list`                | List available badges without starting a viewing session   |
| `--gen-token`           | Sign in through Twitch and save your account configuration |
| `--update`              | Download and install the latest version                    |
| `--help`                | Show the available commands                                |
| `--debug`               | Show technical details and reasons why badges were skipped |
| `--html`                | With `--list`: save the badge page `badges.html` instead   |
| `--config account.json` | Use a different configuration file                         |
| `--lang ru`             | Show messages in Russian (`en` by default)                 |

You can combine `--debug` and `--config` with a mode, for example:

```powershell
.\badge-farmer.exe --list --debug --config account.json
```

To keep a language without the option, choose `5` in the menu, add `"lang": "ru"` to `config.json`, or sign in with `--gen-token --lang ru`; each saves it. Debug lines stay in English.

To set up a separate configuration file, run `.\badge-farmer.exe --gen-token --config account.json`.

Press **Ctrl+C** to stop.

The program saves its state in `config.json.state.json` and uses it on the next launch.

With `--config account.json`, the state file is named `account.json.state.json`.

If there are no badges to collect, the program keeps checking for new ones.

Run only one instance per Twitch account and avoid watching other streams on that account while collecting, otherwise Twitch may count progress incorrectly.

## How it works

1. Checks [StreamDatabase](https://streamdatabase.com) for badges currently awarded for watching and skips badges you already own.
2. Picks a badge, giving priority to rewards you have already started. A badge that would expire while waiting goes first, even over the one being watched, if there is enough time to finish both.
3. Finds an eligible stream and watches it. If the stream drops or progress stops, it switches to another channel.
4. Tracks progress through Twitch and checks whether the badge has been added to your account.

A badge is marked as collected only after Twitch confirms that you own it.

A Twitch channel shows only one of its Drop campaigns, so a free badge may not appear on any channel. The program then watches a Drops-enabled stream from the badge's category for 5 minutes. If the reward shows up in your Drops inventory, it keeps watching. Otherwise it skips the badge for 3 hours.

### Multi-day badges

Some badges require watching for a set time every day over several days. The program reads completed days and the next window from Twitch, stops watching once the daily requirement is met, and moves on to other available badges.

A day is the 24 hours from the first counted minute, not a calendar date. If you skip a day, completed days are kept, while the minutes of an unfinished day reset when its window closes.

For Pokémon evolutions, the program picks the right evolution path itself and does not change the badges shown in your chat. Each stage requires the badge from the previous stage. If the first stage is awarded for a subscription or a gifted subscription, the program continues the chain only after Twitch has counted that subscription. The program never buys anything.

Keep the program running so it comes back for later windows, or restart it to continue from Twitch's progress. Menu item `2` and `--list` show the daily requirement and current progress without starting a viewing session or changing the selected path.

## Limitations

- Only badges awarded for watching are collected. Badges for subscriptions, purchases, Bits, attending TwitchCon and random rewards are skipped.
- Paid evolutions are collected only if your account already has the badge from the previous stage.
- Each run works with one account and watches one stream at a time.
- Badge conditions come from StreamDatabase, where users fill them in. If it lists the wrong number of minutes, the program uses Twitch's number once the reward is clearly identified. If the category, channels or number of days are wrong, the matching reward will not be found.

## Troubleshooting

The program writes a detailed log to `config.json.log` next to `config.json`, even without `--debug`. Attach it when you report a problem. At 5 MB a new file is started and the previous one is kept as `config.json.log.old`.

**`Found 0 available badges`, or a badge is missing from the list.** Choose `7` in the menu and open **Not collected** at the bottom of the page: badges are grouped by the reason they are skipped, such as a paid badge, a random reward or an event that has not started. For the technical reason, run `.\badge-farmer.exe --list --debug` in a terminal.

**`Persisted query unavailable | Update the program`.** Twitch has changed its internal requests. Choose `6` in the menu or download the latest version of the program.

**`Authorization rejected | Run with --gen-token`.** The token is no longer valid. Choose `3` in the menu or run `--gen-token`, and sign in with the same account.

**`Viewing done, but Twitch has not granted the badge`.** Twitch counted all the minutes but did not give the badge. The program does not watch for it again, only checks whether it has arrived. If it does not appear, contact [Twitch support](https://help.twitch.tv).

**Progress does not increase.** Make sure only one instance is running and nobody is watching other streams on this account. If progress stalls for 5 minutes, the program switches to another channel on its own.
