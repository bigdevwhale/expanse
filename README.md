<div align="center">

<img src="docs/logo.png" width="96" alt="Expanse" />

# Expanse

### An endless board for plans and ideas, laid over a quiet painted place

[Website](https://bigdevwhale.github.io/stillcraft/apps/expanse/) · [Download APK](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.apk) · [For computers](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.html) · [Русский](README.ru.md) · [Changelog](CHANGELOG.md)

</div>

Expanse («Простор») is a big sheet with no edges. Put cards on it, draw, join things with arrows, add photos and voice notes. Behind the sheet is a garden room, an attic, a café or a terrace: faint while you work, and there in full when you look up.

The app is in Russian. No ads, no account; boards stay on the device. Android 10 or newer, or Chrome on a computer.

<p align="center">
<img src="docs/screenshots/1-home.png" width="160" alt="Home">
<img src="docs/screenshots/2-plan.png" width="160" alt="A plan">
<img src="docs/screenshots/3-ideas.png" width="160" alt="Ideas">
<img src="docs/screenshots/4-list.png" width="160" alt="The same cards as a list">
<img src="docs/screenshots/5-evening.png" width="160" alt="Evening">
<img src="docs/screenshots/6-place.png" width="160" alt="Looking up from the board">
</p>

## What's inside

- **Board, columns, list.** Three views of the same cards, with statuses, due dates, checklists and a calendar.
- **Draw and join.** Pen, shapes, text, arrows and frames. An arrow follows its card when you move it.
- **Boards inside boards.** A card can open another board. The library has folders, search, templates and a bin.
- **Photos, PDF, voice.** Open a PDF and write over its pages, take a photo with the phone's camera, record a note.
- **Take it with you.** Save as PNG, PDF, SVG or a copy file, or the whole library as one archive.
- **Lamps.** Finished cards light lamps in the room, and finished boards open new places. No points, no streaks, no reminders.
- **Together at home.** A computer can share a board over Wi-Fi, and phones join it by link. This needs the Python server below.

Boards live only on the device, so save an archive now and then: «Мои доски → Скачать архив».

## On a computer

Download [Expanse.html](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.html) and open it in Chrome. PDF import and sharing over Wi-Fi need Python 3.12:

```bash
git clone https://github.com/bigdevwhale/expanse.git
cd expanse
python -m pip install -r requirements.txt
python start.py          # add --lan to share boards on a trusted network
```

## Build the Android app

JDK 17 or 21 (Android Studio's JBR works) and Android SDK 36.

```bash
cd expanse/android
./gradlew assembleDebug
```

The app is a thin Kotlin shell over the same code in `design/`. The full guide and the browser checks are in the [Russian guide](docs/GUIDE.ru.md).

[Privacy](PRIVACY.md) · Bugs and ideas: [issues](https://github.com/bigdevwhale/expanse/issues). Expanse is part of [Stillcraft](https://bigdevwhale.github.io/stillcraft/). MIT licence; the pictures are painted by a neural network. The Forum and Onest fonts are under the SIL Open Font License, see `design/fonts`.
