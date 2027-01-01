## Progress Mingguan (Weekly Progress)

Berikut adalah linimasa perancangan dan pengembangan proyek **Questify** yang direkonstruksi berdasarkan tahapan penyusunan dokumen SRS serta riwayat *git commit* repositori:

📅 **Minggu 9 (13 November 2026 - 19 November 2026)**
* **Analisis Kebutuhan & Perancangan Awal SRS** ( `dokumen-srs` ): Studi kasus pembelajaran mata kuliah Implementasi Basis Data (IBD), identifikasi tiga peran pengguna (`ADMIN` / Tata Usaha, `DOSEN`, `MAHASISWA`), serta perumusan awal 33 spesifikasi kebutuhan fungsional (`REQ-01` s.d. `REQ-33`).

📅 **Minggu 10 (20 November 2026 - 26 November 2026)**
* **Pemodelan Alur Sistem & Basis Data** ( `dokumen-srs` ): Perancangan 14 *Activity Diagram* 3-*swimlane*, penyusunan ERD Konseptual 6 entitas (`AKUN`, `TU`, `DOSEN`, `MAHASISWA`, `MODUL`, `CHALLENGE`), serta pemetaan relasi dan aturan integritas referensial.

📅 **Minggu 11 (27 November 2026 - 3 Desember 2026)**
* **Penyusunan Spesifikasi Teknis & Kamus Data** ( `dokumen-srs` ): Penulisan detail Kamus Data untuk keenam tabel basis data, perancangan mekanisme penyimpanan modul luring berbasis *Local File Storage* (`context.filesDir`) tanpa Room, serta penyusunan kebutuhan non-fungsional dan keamanan RBAC.

📅 **Minggu 12 (4 Desember 2026 - 5 Desember 2026)**
* **Finalisasi Dokumen SRS Questify** ( `dokumen-srs` ): Sinkronisasi entitas `MODUL` dan `CHALLENGE` pada ERD Konseptual dengan Kamus Data, koreksi kardinalitas relasi `1:N` Dosen–Mahasiswa, penyusunan daftar singkatan dan akronim (Subbab 1.6), serta pembersihan akhir dokumen SRS.

📅 **Minggu 13 (6 Desember 2026 - 12 Desember 2026)**
* **Inisialisasi Repositori & Struktur Proyek Backend** ( `e367e2a` , `8d04b48` , `adaeb74` , `1985389` , `e294f92` , `b51c724` , `b9caabe` , `6727a97` , `65eda4b` ): *Initial commit*, pembuatan kerangka direktori `database`, `config`, `controllers`, `middlewares`, `routes`, dan `app.js`, serta konfigurasi `package.json` beserta skrip `start` dan `dev`.
* **Skema Basis Data PostgreSQL & Seeding Awal** ( `ba3605e` , `3a06a58` , `6518376` ): Implementasi migrasi DDL 6 tabel (`akun`, `tu`, `dosen`, `mahasiswa`, `modul`, `challenge`) lengkap dengan *trigger* `updated_at`, konfigurasi koneksi *pool* `pg` dan `dotenv`, serta skrip *seeding* awal (`seed.js`) untuk akun Admin (`tu`), Dosen Pengampu Utama (`id_dosen = 1`), dan Mahasiswa contoh.
* **Autentikasi JWT, RBAC & Entry Point Server** ( `e576ba1` , `77921c2` , `3f25fd7` , `64f3d6a` ): Pengaturan awal server Express (`app.js`) dan *middleware* keamanan, implementasi verifikasi JWT serta otorisasi peran (`authMiddleware.js`), dan pembuatan *endpoint* `login`, `refresh`, `logout`, serta pengambilan profil (`authController.js`, `authRoutes.js`).
* **Manajemen Pengguna Terpusat (Admin)** ( `0a810cd` , `b981365` ): Implementasi operasi CRUDS pengguna (`userController.js`, `userRoutes.js`) dengan transaksi ACID PostgreSQL, pencarian waktu nyata, filter peran, validasi otorisasi Admin, serta pencegahan penghapusan akun yang sedang aktif.

📅 **Minggu 14 (13 Desember 2026 - 16 Desember 2026)**
* **Manajemen Modul Pembelajaran IBD & Unduhan PDF** ( `c757684` , `0632e8f` , `0d841ea` ): Konfigurasi *middleware* unggah Multer (`uploadMiddleware.js`) dengan validasi MIME `application/pdf` dan batas ukuran 10 MB, implementasi CRUDS modul oleh Dosen pemilik (`modulController.js`), pembersihan berkas fisik lama, serta *endpoint* unduhan berkas PDF untuk Mahasiswa (`modulRoutes.js`).
* **Manajemen Challenge & Attempt-Based Range Grading** ( `fe09441` , `e68ea8d` , `0dbc2fa` , `f92aa04` , `efe0d3d` , `3fbf7a4` , `2c00983` , `0052b75` , `10b6002` ): Implementasi lengkap CRUDS *master challenge* (`getAllChallenges`, `getChallengeById`, `createChallenge`, `updateChallenge`, `deleteChallenge`) beserta rute terproteksi (`challengeRoutes.js`), *endpoint* pengiriman jawaban berulang (`submitChallenge`), dan pembaruan mesin kalkulasi penilaian otomatis berdasarkan faktor pengali `jumlah_percobaan` yang selaras dengan tabel *Score Convention*.
* **Analitik & Grafik Perkembangan Mahasiswa** ( `e43d647` , `d3a2eba` , `1f3ca43` ): Implementasi *endpoint* agregasi kemajuan kelas dan rincian percobaan mahasiswa untuk grafik Dosen (`getClassProgressAnalytics`), *endpoint* riwayat nilai pribadi Mahasiswa (`getMyProgress`), serta rute analitik (`analyticsRoutes.js`).

📅 **Minggu 15 (20 Desember 2026 - 26 Desember 2026)**
* **Refactor Skema PostgreSQL & Utilitas Keamanan** (`2306375`, `1193c4d`, `2788294`): Pembaruan besar `database/001_init_schema.sql` dan `database/seed.js` dengan *natural keys*, *views*, *triggers*, fungsi, dan *stored procedures*, serta penambahan `pgErrorHelper.js` dan *hashing* token SHA-256 pada `tokenHelper.js`.
* **Manajemen Refresh Token di PostgreSQL** (`4422a34`): Implementasi penyimpanan, rotasi, dan pencabutan (*revoke*) *refresh token* di PostgreSQL pada `authController.js` dan penyesuaian `authMiddleware.js`.
* **Migrasi ke Views/SP & Perbaikan Rute Modul** (`19ffbd1`, `2dc91ce`, `3646b8b`): Pemindahan `user`, `modul`, `challenge`, `analytics` controller serta `uploadMiddleware.js` ke *views* dan *stored procedures*, perbaikan penanganan unggah/unduh di `modulRoutes.js`, dan sinkronisasi branch (`Merge branch 'main'`).
* **Setup Sequelize ORM & CLI** (`b1993de`, `7d899b8`, `eb7ccdb`, `07aa15b`, `3487a97`, `1b201d8`, `f6e9833`): Penambahan dependensi `sequelize`, `pg-hstore`, dan `sequelize-cli`, pembuatan `.sequelizerc`, `src/config/sequelize.js`, `src/models/index.js`, serta penyesuaian `src/config/config.js` dengan variabel lingkungan PostgreSQL.
* **Pembuatan Model Sequelize & Relasi Entitas** (`6d3a9ec`, `59dfada`, `558e871`, `1a82cfa`, `6b543bc`, `3742e1c`, `141ca91`, `7920b68`, `60bda1f`, `d4d5e02`, `33230fc`): Pembuatan sembilan model Sequelize (`Akun`, `Tu`, `Dosen`, `Mahasiswa`, `RefreshToken`, `Modul`, `Challenge`, `SoalChallenge`, `HasilChallenge`) beserta penetapan relasi antar-entitasnya.
* **Peningkatan Error Handling & Registrasi Admin** (`09e248f`, `85a5ed1`): Perluasan `pgErrorHelper.js` untuk validasi serta *constraint* Sequelize, dan penambahan *endpoint* registrasi berbasis peran khusus `ADMIN` di `authController.js` serta `authRoutes.js`.
* **Migrasi Controller, Koneksi DB & Seeding ke Sequelize ORM** (`0b0d67f`, `dee663b`, `b8735fc`, `17ab37a`, `6f62350`): Migrasi penuh operasi CRUD dan pencarian pada `user`, `modul`, `analytics`, serta `challenge` controller ke Sequelize ORM, migrasi `src/config/db.js`, penerapan *global error handling* di `src/app.js`, dan migrasi `database/seed.js` dengan *transaction handling*.
* **Integrasi Supabase Storage, Vercel & Dokumentasi OpenAPI** (`bed7fce`, `1929652`, `0c8adf6`, `0872283`): Migrasi unggah/unduh PDF modul ke Supabase Storage (`src/config/supabase.js`), penambahan konfigurasi deployment `vercel.json` dan dokumentasi *serverless* Swagger/OpenAPI (`src/docs/openapi.js`), penambahan aset antarmuka statis (`public/index.html`, `public/app.js`, `public/styles.css`), penghapusan *endpoint* ganda `/api/auth/register`, serta pembaruan `.env.example` untuk konfigurasi Supabase.
* **Fitur Import Data CSV** (`4fa0f19`, `ab1f9ab`): Pembuatan utilitas `src/utils/csvParser.js`, dukungan unggah CSV pada `uploadMiddleware.js`, serta penambahan *endpoint* impor CSV lengkap dengan validasi dan *error handling* untuk data pengguna (`userController.js`, `userRoutes.js`) dan *challenge* (`challengeController.js`, `challengeRoutes.js`).

📅 **Minggu 16 (27 Desember 2026 - 1 Desember 2026)**
* **Validasi Pengulangan Challenge & Pembatasan Submission** (`08c7a6a`): Penambahan logika pengecekan nilai yang dapat diulang (*repeatable grades*) dan pembatasan pengiriman (*submission restrictions*) pada `analyticsController.js` dan `challengeController.js`.
