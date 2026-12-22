# ReyCode Cloud

Website panel server ReyCode di server `a87e69d5`, struktur root seperti Warung Panel: `config.js`, `index.js`, `public/`, `database/`, `system/`.

Domain: `https://cloud.reycode.loc.cc`, port `2000`.

Isi `.env` dari `.env.example`, lalu restart server. Secret jangan dikirim lewat chat.

Login Google memakai OAuth dengan redirect URI:

```text
https://cloud.reycode.loc.cc/auth/google/callback
```

Env Google yang harus diisi owner:

```env
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://cloud.reycode.loc.cc/auth/google/callback
```

Akun Google dengan email yang sama terhubung ke akun existing. Jika email cocok `CREATOR_EMAIL`, role otomatis creator.

## Struktur halaman

- `public/index.html` — login
- `public/dashboard/index.html` — `/dashboard`
- `public/beli/index.html` — `/beli`
- `public/topup/index.html` — `/topup`
- `public/panelserver/index.html` — `/panelserver` dan detail `/panelserver/:id`
- `public/saldo/index.html` — `/saldo`
- `public/profile/index.html` — `/profile`
- `public/panelowner/index.html` — `/panelowner`, khusus creator
- `public/downloader/index.html` — `/downloader`, menu hamburger saja
- `public/assets/app.css` dan `public/assets/app.js` — shared CSS/JS

## Panel Owner dan Notifikasi

- `/panelowner` hanya untuk creator; menu Owner hanya tampil untuk creator.
- Owner bisa melihat detail user, edit nama/email/role/saldo, menghapus user dengan konfirmasi modal, melihat total saldo masuk/keluar, riwayat beli/topup/saldo, order QRIS, serta jumlah dan daftar server user.
- Creator tidak bisa menghapus diri sendiri, dan user yang masih punya server tidak bisa dihapus.
- Owner bisa membuat notifikasi judul + isi untuk semua user termasuk creator atau user tertentu, melihat jumlah penerima/dibaca, dan menghapus notifikasi.
- User melihat badge unread di lonceng, membuka modal notifikasi, menandai satu/semua dibaca, dan menghapus notifikasi miliknya.

## Paket

| Paket | RAM | CPU | Disk | Bulanan | Per jam |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mini | 4GB | 200% | 10GB | Rp5.000 | Rp25 |
| Nano | 5GB | 250% | 12GB | Rp6.000 | Rp30 |
| Basic | 6GB | 300% | 15GB | Rp7.000 | Rp35 |
| Standard | 7GB | 350% | 18GB | Rp8.000 | Rp40 |
| Pro | 8GB | 400% | 20GB | Rp9.000 | Rp45 |
| Ultra | 10GB | 500% | 25GB | Rp11.000 | Rp55 |

Trial Nano 5GB gratis 3 hari, 1x per akun. Harga dan spesifikasi baru hanya untuk pembelian baru; server existing tetap memakai paket saat server dibuat.

## Teks promosi

```text
🚀 REYCODE CLOUD 🚀
Panel Bot Jalan Terus, Tanpa Ribet!

🔥 Gratis Trial Nano 5GB 3 Hari
💸 Paket RAM 4GB mulai Rp5.000/bulan
⏰ Per jam mulai Rp25
⚡ Upload ZIP lalu Start
🖥️ Console realtime kayak Pterodactyl
🔐 Login Google + panel pribadi
💳 Topup saldo QRIS
🟢 Node.js • Python • Golang

🌐 cloud.reycode.loc.cc
📲 Order: wa.me/6281260512743
```


## Downloader

- Menu Downloader hanya ada di hamburger, bukan navbar bawah.
- Platform TikTok, Instagram, YouTube, dan Spotify memakai REST API ReyCode sendiri dari backend Cloud.
- Owner wajib mengisi env berikut di panel `.env` ReyCode Cloud lalu restart. API key tidak dikirim ke browser dan tidak boleh masuk GitHub.

```env
REYCODE_API_KEY=
REYCODE_API_URL=https://restapi.reycode.loc.cc
```

- Hasil menampilkan thumbnail, judul, author, tombol Video/Foto, MP3, Copy Link, dan riwayat per user.
- Spotify memakai info Spotify lalu audio Auralys bila upstream menyediakan; bila hanya preview yang tersedia, UI memberi catatan jujur.
