# Waktu Solat

GNOME Shell extension showing Malaysian prayer times in the top bar: the next prayer with a
countdown, the day's schedule in the menu, and a notification at each prayer time. The zone is
detected from your location or chosen by hand.

Prayer times come from a static copy published on this project's GitHub Pages, refreshed weekly
from JAKIM e-solat. If Pages is unreachable, the extension uses its saved copy, or asks
e-solat.gov.my directly when it has none.

This is a work in progress; see `CLAUDE.md` for the design.

## Data

- Prayer times: JAKIM e-solat (e-solat.gov.my).
- Zone boundaries: Department of Statistics Malaysia (DOSM), Open Data Licence; geoBoundaries
  (CC BY 4.0). This project is not affiliated with or endorsed by JAKIM or DOSM.

## License

GPL-2.0-or-later. See `LICENSE`.
