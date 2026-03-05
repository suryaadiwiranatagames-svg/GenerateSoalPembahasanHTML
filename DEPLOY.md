# Deploy Aman (Vercel / Netlify)

## Prinsip keamanan
- Jangan simpan `GEMINI_API_KEY` di `index.html` atau JS frontend.
- Simpan key hanya di environment variable backend/serverless.

## Local development (paling mudah)
1. Simpan key lokal di `config.local.js`:
   - `window.APP_CONFIG = { GEMINI_API_KEY: "..." }`
2. Jalankan Live Server di folder project (mis. `http://127.0.0.1:5500`).
3. Jika `config.local.js` belum ada, aplikasi akan minta key via popup sekali lalu simpan di browser.

Alternatif:
1. Pakai `.env.local` / `.env` berisi `GEMINI_API_KEY` (jika Live Server Anda mengizinkan akses dotfile).
2. Jalankan Live Server di folder project (mis. `http://127.0.0.1:5500`).
3. Aplikasi otomatis fallback ke direct Gemini jika endpoint backend tidak ada.

Opsi lain: Anda tetap bisa jalankan `node server.js` (atau `npm run dev`) jika ingin mode backend lokal penuh.

## Vercel
1. Import repo ke Vercel.
2. Set Environment Variables:
   - `GEMINI_API_KEY` = API key Anda
   - `GEMINI_MODEL` = `gemini-2.5-flash` (opsional)
3. Deploy.
4. Frontend otomatis memanggil `/api/generate` (function di `api/generate.js`).

## Netlify
1. Import repo ke Netlify.
2. Set Environment Variables:
   - `GEMINI_API_KEY` = API key Anda
   - `GEMINI_MODEL` = `gemini-2.5-flash` (opsional)
3. Deploy.
4. Redirect `/api/generate` ke Netlify Function sudah diatur di `netlify.toml`.

## Git safety
- `.gitignore` mengabaikan `.env`, `.env.local`, dan file env lainnya.
- `.gitignore` juga mengabaikan `config.local.js`.
- Template yang boleh di-commit hanya `.env.example`.
