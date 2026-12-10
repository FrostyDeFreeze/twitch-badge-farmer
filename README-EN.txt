BADGE FARMER — QUICK START

The program watches Twitch streams for you and collects free global badges
that are granted for viewing. Use it at your own risk: Twitch does not officially support this.

Full guide: https://github.com/FrostyDeFreeze/twitch-badge-farmer/blob/main/README.md


1. OPEN A CONSOLE

Windows: open the folder with badge-farmer.exe in File Explorer, type powershell
in the address bar and press Enter.
Linux / macOS: open a terminal in the program folder. In the commands below use ./badge-farmer
instead of .\badge-farmer.exe


2. FIRST RUN — SIGN IN TO TWITCH (once)

.\badge-farmer.exe --gen-token

A browser opens: sign in to the Twitch account you want to use and confirm
(enter the code from the console if asked). Wait for "Config saved".
A config.json file appears next to the program. Never share it: it holds your token.


3. START COLLECTING

.\badge-farmer.exe

Keep the window open while it collects. To stop: Ctrl+C.


4. SHOW AVAILABLE BADGES (without watching)

.\badge-farmer.exe --list


5. UPDATING

Stop the program, replace badge-farmer.exe with the new one, keep config.json in the same folder.


IF SOMETHING GOES WRONG

"Authorization rejected" — repeat step 2 with the same account.
"Update the program" — download the latest release:
https://github.com/FrostyDeFreeze/twitch-badge-farmer/releases
A badge never shows up — run with --debug, it shows why badges are skipped.
Progress does not grow — run only one copy of the program and do not watch Twitch
on this account while it collects.
