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
- `public/assets/app.css` dan `public/assets/app.js` — shared CSS/JS
