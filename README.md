# Waktu Solat

[Bahasa Melayu](README.ms.md)

Malaysian prayer times in the GNOME top bar, from JAKIM e-solat.

<img src="docs/screenshots/menu.png" width="292" alt="Top bar showing “Dhuhr in 5h 54m”, with the menu open on the day's prayer times for Kuala Lumpur">

- The next prayer and the time left, always in the top bar.
- The day's times, the Hijri date and the qibla in the menu.
- A notification at each prayer time, and a reminder up to 60 minutes before if you want one.
- A sound at prayer times if you want one, with your own audio file for each prayer.
- All of JAKIM's zones. Choose yours, or let it follow your location.
- Works offline once the year's times are saved.
- English and Malay.

## Requirements

GNOME 51, as in Ubuntu 26.10 and Fedora 45. Check yours with `gnome-shell --version`. GNOME 50
(Ubuntu 26.04 LTS, Fedora 44) is not supported yet.

## Install

1. Download and install the latest release:

   ```sh
   curl -fLO https://github.com/muhdlaziem/waktu-solat/releases/latest/download/waktu-solat@muhdlaziem.github.io.shell-extension.zip
   gnome-extensions install --force waktu-solat@muhdlaziem.github.io.shell-extension.zip
   ```

2. Log out and log in again, so that GNOME finds it.
3. Turn it on:

   ```sh
   gnome-extensions enable waktu-solat@muhdlaziem.github.io
   ```

## Choose your zone

It starts with Kuala Lumpur (WLY01). Click the prayer time in the top bar, then **Settings**.

<img src="docs/screenshots/zone.png" width="560" alt="The Zone page of the settings, with automatic detection and the zone list">

- **By hand:** pick your zone from the list. You can search it by district.
- **Automatically:** turn on **Detect Zone Automatically**. Location Services must be on too
  (GNOME Settings → Privacy & Security → Location).

The **General** page has the top bar, notification and sound options.

<img src="docs/screenshots/general.png" width="560" alt="The General page of the settings, with prayer, top bar, notification and data options">

### If your location is only approximate

Turn off **Detect Zone Automatically** and choose your zone by hand. If your computer stays within
one zone, that is all you need.

The extension asks GNOME's location service to find you by the Wi-Fi networks or mobile towers
around you. The service looks them up in the location database your system is set to use. If that
database does not cover your area, or your system has none, GNOME has only a rough guess, such as
from your IP address. The extension ignores it, because it can point to another state.

The extension does not use a laptop's built-in GPS. Following your location would keep it switched
on and drain the battery, and Wi-Fi is precise enough to tell the zone.

### Add your area to BeaconDB

Many systems use [BeaconDB](https://beacondb.net/), a community database that anyone can add to.
Ubuntu 26.10 and Fedora 45 use it unless the setting was changed. If your system uses it and you
have an Android phone, you can add the places you go.

This shares where you scan, and the position of the Wi-Fi networks, mobile towers and Bluetooth
beacons there, your neighbours' included. Read
[BeaconDB's privacy notice](https://beacondb.net/privacy) first.

BeaconDB needs at least two Wi-Fi networks near you, so this may not help where there is only one.

1. Install [NeoStumbler](https://neostumbler.malkki.xyz/) on the phone, and press **Yes** when it
   asks about sending data to BeaconDB.
2. Press **Start scanning** and spend a few minutes in and around each place. Then press
   **Stop scanning**, and **Send reports**.
3. Wait at least 10 minutes, then restart the computer. Otherwise GNOME may repeat its old answer.
4. Turn on **Detect Zone Automatically** again.

## Update or remove

The extension does not update itself. To update, repeat the install commands, then log out and log
in again. To hear about new versions, choose **Watch → Custom → Releases** on GitHub. The
[changelog](CHANGELOG.md) says what changed.

Prayer times and zone changes do not need an update: the extension downloads them by itself.

To remove it:

```sh
gnome-extensions uninstall waktu-solat@muhdlaziem.github.io
```

## Privacy

- No tracking and no analytics.
- It downloads prayer times from this project's GitHub Pages, a copy of JAKIM e-solat refreshed
  every week. If it can't, and has no saved copy, it asks e-solat.gov.my directly. Like any website,
  these servers see your IP address and the zone you ask for.
- Your location is matched to a zone on your computer, and the extension sends it nowhere. To find
  it, GNOME's location service may send the Wi-Fi networks or mobile towers near you to the location
  database your system is set to use, such as BeaconDB. It is used only when you turn on detection
  or press **Detect Now**.

## Problems

Look for messages from the extension:

```sh
journalctl -b -o cat /usr/bin/gnome-shell | grep 'Waktu Solat'
```

Then [open an issue](https://github.com/muhdlaziem/waktu-solat/issues) with those messages, if
any, your GNOME version and your zone.

## Build it yourself

If you would rather not use the release, you can build the same zip. You need:

- git and gettext: `sudo apt install git gettext` or `sudo dnf install git gettext`
- [Node.js](https://nodejs.org/) 26 or newer (Ubuntu 26.10's own package is older)

```sh
git clone https://github.com/muhdlaziem/waktu-solat.git
cd waktu-solat
npm ci
npm run pack
gnome-extensions install --force dist/waktu-solat@muhdlaziem.github.io.shell-extension.zip
```

Log out and log in again, then turn it on as above. The extension no longer needs the folder, but if
you keep it, you can update with `git pull` and the last three commands.

### Development

`npm run install-ext` builds the extension and links GNOME to this folder's `dist/`, so the folder
must stay. Log out and log in again to run a new build. `CLAUDE.md` describes the design, and
`pipeline/README.md` the data.

## Data and licence

- Prayer times: JAKIM e-solat (e-solat.gov.my).
- Zone boundaries: Department of Statistics Malaysia (DOSM), Open Data Licence; geoBoundaries
  (CC BY 4.0).
- This project is not affiliated with or endorsed by JAKIM or DOSM.

The code was written with AI help. It is not on extensions.gnome.org for now, as its rules do not
accept AI-generated extensions.

Licensed under GPL-2.0-or-later. See `LICENSE`.
