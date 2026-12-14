BADGE FARMER — QUICK START

The program watches Twitch streams for you and collects free global badges
that are granted for viewing. Use it at your own risk: Twitch does not officially support this.

Full guide: https://github.com/FrostyDeFreeze/twitch-badge-farmer/blob/main/README.md
Updates and release news: https://t.me/badge_farmer


1. LAUNCH

Windows and macOS: double-click badge-farmer.exe (on macOS, badge-farmer).
Linux: run ./badge-farmer in a terminal in the program folder.
A menu opens. Type an item number and press Enter:

[1] Collect all available badges
[2] Available badges
[3] Sign in to Twitch
[4] Sign out
[5] Русский
[6] Check for updates
[7] Badges in the browser, with pictures
[8] Select and collect one badge
[0] Exit

If Windows says "Windows protected your PC", choose "More info", then "Run anyway".
If macOS refuses to open the program: System Settings → Privacy & Security → "Open Anyway".


2. FIRST RUN — SIGN IN (once)

Choose 3. A browser opens: sign in to the Twitch account you want to use and confirm
(enter the code from the program window if asked). Wait for "Config saved".
A config.json file appears next to the program. Never share it: it holds your token.


3. COLLECTING

Choose 2 to see available badges and the progress on each, or 7 for a page with pictures.
Choose 1 to collect all available badges, or 8 to choose one badge to collect.
Keep the window open while it collects.
Ctrl+C stops collecting and returns to the menu.


4. SWITCH ACCOUNTS

Choose 4 (sign out), then 3 (sign in to the other account).


5. UPDATING

When a new version is out, the menu offers it on launch: answer y and the program
downloads it, replaces itself and restarts. Item 6 checks at any time.
By hand: close the program, replace badge-farmer.exe, keep config.json in the same folder.


IF SOMETHING GOES WRONG

"Authorization rejected" — choose 3 again and sign in with the same account.
"Update the program" — choose 6 in the menu or download the latest release:
https://github.com/FrostyDeFreeze/twitch-badge-farmer/releases
A badge never shows up — choose 7 and open "Not collected" at the bottom of the page:
it says why each badge is skipped.
A detailed log is in config.json.log next to the program. Attach it
when you report a problem.
Progress does not grow — run only one copy of the program and do not watch Twitch
on this account while it collects.
