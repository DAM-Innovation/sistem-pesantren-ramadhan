# Sistem Informasi Pesantren Ramadhan (Tahap 1: Fondasi)

Aplikasi web manajemen Pesantren Ramadhan berbasis React, TypeScript, Vite, Tailwind CSS, dan Supabase.

## Cara Menjalankan Lokal
1. Salin `.env.example` menjadi `.env` lalu isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
2. Jalankan `npm install`
3. Jalankan `npm run dev`

## Cara Deploy ke Vercel
1. Unggah seluruh isi folder ini ke repository GitHub.
2. Import repository di Vercel (Framework Preset: Vite).
3. Tambahkan Environment Variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Klik Deploy.
