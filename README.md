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
