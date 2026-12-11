BADGE FARMER — QUICK START

The program watches Twitch streams for you and collects free global badges
that are granted for viewing. Use it at your own risk: Twitch does not officially support this.

Full guide: https://github.com/FrostyDeFreeze/twitch-badge-farmer/blob/main/README.md
Updates and release news: https://t.me/badge_farmer


1. LAUNCH

Windows and macOS: double-click badge-farmer.exe (on macOS, badge-farmer).
Linux: run ./badge-farmer in a terminal in the program folder.
A menu opens. Type an item number and press Enter:

[1] Start collecting badges
[2] Available badges
[3] Sign in to Twitch
[4] Sign out
[5] Русский
[0] Exit

If Windows says "Windows protected your PC", choose "More info", then "Run anyway".
If macOS refuses to open the program: System Settings → Privacy & Security → "Open Anyway".


2. FIRST RUN — SIGN IN (once)

Choose 3. A browser opens: sign in to the Twitch account you want to use and confirm
(enter the code from the program window if asked). Wait for "Config saved".
A config.json file appears next to the program. Never share it: it holds your token.


3. COLLECTING

Choose 2 to see available badges and the progress on each.
Choose 1 to start collecting. Keep the window open while it collects.
Ctrl+C stops collecting and returns to the menu.


4. SWITCH ACCOUNTS

Choose 4 (sign out), then 3 (sign in to the other account).


5. UPDATING

Close the program, replace badge-farmer.exe with the new one, keep config.json in the same folder.


IF SOMETHING GOES WRONG

"Authorization rejected" — choose 3 again and sign in with the same account.
"Update the program" — download the latest release:
https://github.com/FrostyDeFreeze/twitch-badge-farmer/releases
A badge never shows up — run the program from a console with --debug
(.\badge-farmer.exe --list --debug), it shows why badges are skipped.
Progress does not grow — run only one copy of the program and do not watch Twitch
on this account while it collects.
