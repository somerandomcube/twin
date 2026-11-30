# Twin

A whole second phone in an app. Open it and the screen "wakes" onto its own lock screen; unlock it and you're on a separate phone with its own home screen, apps, accounts and passcodes. Leaving the app counts as switching the phone off, so coming back always lands on the lock screen.

**Live:** https://somerandomcube.github.io/twin/

## Run it on this PC

```
python twin/serve.py
```

Open http://localhost:5180. On a computer the phone is shown in a frame (the side button is the power button).

## Put it on your phone

It installs from the browser as an app (own icon, full screen, offline). That needs an `https://` address:

- **Host it** on any static https host (e.g. GitHub Pages: push the `twin` folder to a repo and turn on Pages). Then:
  - Android (Chrome): open the link, ⋮ → **Install app**.
  - iPhone (Safari): open the link, Share → **Add to Home Screen**.
- **Quick look over Wi-Fi** (no install): `python twin/serve.py 5180 --lan` and open the printed address on the phone. Over plain http the camera, flashlight and offline mode don't work and it opens as a normal web page.

## What's in it

- Lock screen: wallpaper (built-in, colour or your own photo with zoom/position/blur/darken), 7 clock fonts, colours, size, 3 layouts, message, status-bar text, notifications, flashlight + camera buttons. Long-press it to customise.
- Passcode keypad (4 or 6 digits, lockout after 5 wrong tries), always-on display, tap/double-tap to wake.
- Accounts: each is a separate phone. Hidden accounts aren't listed anywhere; you open one by typing its passcode on the visible lock screen.
- Home screen: pages, dock, date widget, drag to rearrange (long-press), app drawer (swipe up), control centre + notifications (swipe down), shortcuts to real websites/apps.
- Apps: Settings, Notes, Calculator, Clock (world clock, stopwatch, timer), Photos, Camera, Calendar.
- Backup: Settings → Storage & Backup exports an account to one file and imports it back.

## Limits

- It's a web app, not a Play Store APK, and it can't replace the phone's real lock screen.
- Everything is stored in the browser on that phone. Clearing the browser's site data for Twin erases it, so export backups.
- The passcode is a privacy screen, not encryption.
- Flashlight needs Android Chrome. iPhones don't let websites vibrate or use the torch.
- Timers and calendar alerts only fire while Twin is open (or recently backgrounded).
