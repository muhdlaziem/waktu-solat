# Waktu Solat

[English](README.md)

Waktu solat Malaysia pada bar atas GNOME, daripada JAKIM e-solat.

<img src="docs/screenshots/menu-ms.png" width="292" alt="Bar atas memaparkan “Zohor dalam 5j 57m”, dengan menu waktu solat hari ini bagi Kuala Lumpur">

- Waktu solat seterusnya dan baki masa, sentiasa pada bar atas.
- Waktu solat hari ini, tarikh Hijrah dan arah kiblat dalam menu.
- Pemberitahuan pada setiap waktu solat, dan peringatan sehingga 60 minit lebih awal jika anda mahu.
- Bunyi pada waktu solat jika anda mahu, dengan fail audio sendiri bagi setiap waktu.
- Semua zon JAKIM. Pilih zon anda, atau biarkan ia mengikut lokasi anda.
- Berfungsi tanpa Internet selepas waktu solat tahun itu disimpan.
- Bahasa Melayu dan Inggeris.

## Keperluan

GNOME 51, seperti dalam Ubuntu 26.10 dan Fedora 45. Semak versi anda dengan
`gnome-shell --version`. GNOME 50 (Ubuntu 26.04 LTS, Fedora 44) belum disokong.

## Pasang

1. Muat turun dan pasang keluaran terkini:

   ```sh
   curl -fLO https://github.com/muhdlaziem/waktu-solat/releases/latest/download/waktu-solat@muhdlaziem.github.io.shell-extension.zip
   gnome-extensions install --force waktu-solat@muhdlaziem.github.io.shell-extension.zip
   ```

2. Log keluar dan log masuk semula supaya GNOME menemuinya.
3. Hidupkan sambungan ini:

   ```sh
   gnome-extensions enable waktu-solat@muhdlaziem.github.io
   ```

## Pilih zon anda

Zon asal ialah Kuala Lumpur (WLY01). Klik waktu solat pada bar atas, kemudian **Tetapan**.

- **Pilih sendiri:** pilih zon anda daripada senarai. Anda boleh mencari nama daerah.
- **Automatik:** hidupkan **Kesan Zon Secara Automatik**. Perkhidmatan Lokasi juga perlu dihidupkan
  (Tetapan GNOME → Privasi & Keselamatan → Lokasi).

Jika ia menyatakan bahawa lokasi hanya anggaran, GNOME tidak dapat mengesan lokasi anda dengan cukup
tepat untuk menentukan zon. Pilih zon sendiri.

Halaman **Umum** mengandungi pilihan bar atas, pemberitahuan dan bunyi.

## Kemas kini atau buang

Sambungan ini tidak mengemas kini dirinya sendiri. Untuk mengemas kini, ulang arahan pemasangan,
kemudian log keluar dan log masuk semula. Untuk mengetahui versi baharu, pilih
**Watch → Custom → Releases** di GitHub. [Log perubahan](CHANGELOG.md) (dalam bahasa Inggeris)
menyenaraikan perkara yang berubah.

Waktu solat dan perubahan zon tidak memerlukan kemas kini: sambungan ini memuat turunnya sendiri.

Untuk membuangnya:

```sh
gnome-extensions uninstall waktu-solat@muhdlaziem.github.io
```

## Privasi

- Tiada penjejakan dan tiada analitik.
- Ia memuat turun waktu solat dari GitHub Pages projek ini, iaitu salinan JAKIM e-solat yang
  diperbaharui setiap minggu. Jika gagal dan tiada salinan yang disimpan, ia bertanya terus kepada
  e-solat.gov.my. Seperti mana-mana laman web, pelayan ini nampak alamat IP anda dan zon yang
  diminta.
- Lokasi anda dipadankan dengan zon pada komputer anda sendiri, dan sambungan ini tidak
  menghantarnya ke mana-mana. Untuk mencari lokasi, perkhidmatan lokasi GNOME mungkin menghantar rangkaian Wi-Fi
  berdekatan kepada penyedia yang ditetapkan pada sistem anda. Ia digunakan hanya apabila anda
  menghidupkan pengesanan atau menekan **Kesan Sekarang**.

## Masalah

Cari mesej daripada sambungan ini:

```sh
journalctl -b -o cat /usr/bin/gnome-shell | grep 'Waktu Solat'
```

Kemudian [buka isu](https://github.com/muhdlaziem/waktu-solat/issues) dengan mesej itu (jika ada),
versi GNOME dan zon anda.

## Bina sendiri

Jika anda tidak mahu menggunakan keluaran siap, anda boleh membina zip yang sama. Anda memerlukan:

- git dan gettext: `sudo apt install git gettext` atau `sudo dnf install git gettext`
- [Node.js](https://nodejs.org/) 26 atau lebih baharu (pakej Ubuntu 26.10 sendiri lebih lama)

```sh
git clone https://github.com/muhdlaziem/waktu-solat.git
cd waktu-solat
npm ci
npm run pack
gnome-extensions install --force dist/waktu-solat@muhdlaziem.github.io.shell-extension.zip
```

Log keluar dan log masuk semula, kemudian hidupkannya seperti di atas. Sambungan ini tidak lagi
memerlukan folder itu, tetapi jika anda menyimpannya, anda boleh mengemas kini dengan `git pull` dan
tiga arahan terakhir.

## Data dan lesen

- Waktu solat: JAKIM e-solat (e-solat.gov.my).
- Sempadan zon: Jabatan Perangkaan Malaysia (DOSM), Open Data Licence; geoBoundaries (CC BY 4.0).
- Projek ini tidak bergabung dengan atau disokong oleh JAKIM atau DOSM.

Kod ini ditulis dengan bantuan AI. Buat masa ini ia tiada di extensions.gnome.org, kerana
peraturannya tidak menerima sambungan yang dijana oleh AI.

Dilesenkan di bawah GPL-2.0-or-later. Lihat `LICENSE`.
