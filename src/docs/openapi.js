const errorResponse = (description, exampleMessage) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
      example: {
        status: 'error',
        message: exampleMessage,
      },
    },
  },
});

const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Questify REST API',
    version: '1.0.0',
    description:
      'Dokumentasi resmi REST API backend Questify (Express + Sequelize + Supabase PostgreSQL & Storage).\n\n' +
      '**Cara Menggunakan:**\n' +
      '1. Jalankan `POST /api/auth/login` untuk memperoleh `accessToken` dan `refreshToken`.\n' +
      '2. Klik tombol **Authorize** di kanan atas, masukkan `accessToken` saja (tanpa awalan `Bearer `).\n' +
      '3. Uji endpoint sesuai hak akses role (`ADMIN`, `DOSEN`, atau `MAHASISWA`).\n\n' +
      '**Catatan Kontrak Penting:**\n' +
      '- `POST /api/auth/register` memakai field generik (`nomor_induk`, `nama_lengkap`, `kelas`).\n' +
      '- `POST /api/users` & `PUT /api/users/{id}` memakai field spesifik per role (`nip`/`nama_tu`, `nidn`/`nama_dosen`, `nim`/`nama_mhs`, `kelas`).',
  },
  servers: [
    {
      url: '/',
      description: 'Server aktif saat ini (otomatis mengikuti localhost maupun Vercel)',
    },
    {
      url: 'http://localhost:3000',
      description: 'Local Development',
    },
  ],
  tags: [
    { name: 'Health', description: 'Pemeriksaan status server' },
    { name: 'Auth', description: 'Autentikasi JWT, registrasi oleh Admin, refresh token, dan profil aktif' },
    { name: 'Users', description: 'Manajemen pengguna lintas role — khusus ADMIN (CRUDS)' },
    { name: 'Moduls', description: 'Manajemen modul pembelajaran PDF di Supabase Storage (CRUDS)' },
    { name: 'Challenges', description: 'Manajemen challenge beserta soal dan submit jawaban mahasiswa (CRUDS)' },
    { name: 'Analytics', description: 'Analitik progres kelas (DOSEN) dan riwayat nilai pribadi (MAHASISWA)' },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Masukkan JWT accessToken hasil dari POST /api/auth/login atau POST /api/auth/refresh.',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string', example: 'Pesan error yang menjelaskan penyebab kegagalan.' },
        },
        required: ['status', 'message'],
      },
      RoleEnum: {
        type: 'string',
        enum: ['ADMIN', 'DOSEN', 'MAHASISWA'],
      },
      PredikatEnum: {
        type: 'string',
        enum: ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'],
      },
      KunciJawabanEnum: {
        type: 'string',
        enum: ['A', 'B', 'C', 'D'],
      },
      ProfileTu: {
        type: 'object',
        properties: {
          nip: { type: 'string', example: '198501012010011001' },
          nama_tu: { type: 'string', example: 'Staf Tata Usaha IBD' },
        },
      },
      ProfileDosen: {
        type: 'object',
        properties: {
          nidn: { type: 'string', example: '0512088901' },
          nama_dosen: { type: 'string', example: 'Dosen Pengampu IBD' },
        },
      },
      ProfileMahasiswa: {
        type: 'object',
        properties: {
          nim: { type: 'string', example: '20240140001' },
          nama_mhs: { type: 'string', example: 'Bagas Satya Widhi' },
          kelas: { type: 'string', example: 'A' },
        },
      },
      UserFlat: {
        type: 'object',
        properties: {
          id_akun: { type: 'integer', example: 3 },
          nip_tu: { type: 'string', nullable: true, example: '198501012010011001' },
          email: { type: 'string', format: 'email', example: 'mahasiswa@questify.ac.id' },
          role: { $ref: '#/components/schemas/RoleEnum' },
          nama_lengkap: { type: 'string', nullable: true, example: 'Bagas Satya Widhi' },
          nomor_induk: { type: 'string', nullable: true, example: '20240140001' },
          kelas: { type: 'string', nullable: true, example: 'A' },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      Modul: {
        type: 'object',
        properties: {
          id_modul: { type: 'integer', example: 1 },
          nidn: { type: 'string', example: '0512088901' },
          nama_dosen: { type: 'string', nullable: true, example: 'Dosen Pengampu IBD' },
          judul_modul: { type: 'string', example: 'Normalisasi Basis Data' },
          deskripsi: { type: 'string', example: 'Materi 1NF sampai BCNF beserta contoh kasus.' },
          nama_file: { type: 'string', example: 'normalisasi-db.pdf' },
          file_path: { type: 'string', example: 'modul-1766920000000-a1b2c3d4.pdf' },
          jumlah_challenge: { type: 'integer', example: 2 },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      HasilRingkas: {
        type: 'object',
        properties: {
          id_hasil: { type: 'integer', example: 1 },
          skor_mentah: { type: 'number', example: 100 },
          skor_akhir: { type: 'number', example: 79 },
          jumlah_percobaan: { type: 'integer', example: 2 },
          predikat: { $ref: '#/components/schemas/PredikatEnum' },
          label_predikat: { type: 'string', nullable: true, example: 'Very good' },
          bobot_nilai: { type: 'number', example: 3.5 },
          submitted_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      ChallengeMeta: {
        type: 'object',
        properties: {
          id_challenge: { type: 'integer', example: 1 },
          id_modul: { type: 'integer', example: 1 },
          judul_modul: { type: 'string', nullable: true, example: 'Normalisasi Basis Data' },
          nidn: { type: 'string', example: '0512088901' },
          nama_dosen: { type: 'string', nullable: true, example: 'Dosen Pengampu IBD' },
          judul_challenge: { type: 'string', example: 'Kuis Normalisasi Basis Data 1' },
          jumlah_soal: { type: 'integer', example: 2 },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
          hasil_saya: {
            allOf: [{ $ref: '#/components/schemas/HasilRingkas' }],
            nullable: true,
            description: 'Hanya disertakan pada response untuk role MAHASISWA.',
          },
        },
      },
      SoalInput: {
        type: 'object',
        required: ['pertanyaan', 'opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'kunci_jawaban'],
        properties: {
          nomor_soal: {
            type: 'integer',
            minimum: 1,
            maximum: 32767,
            description: 'Opsional. Jika kosong, otomatis memakai urutan array (1, 2, ...).',
            example: 1,
          },
          pertanyaan: {
            type: 'string',
            example: 'Bentuk normal pertama (1NF) mensyaratkan setiap kolom bersifat?',
          },
          opsi_a: { type: 'string', maxLength: 255, example: 'Atomik' },
          opsi_b: { type: 'string', maxLength: 255, example: 'Redundan' },
          opsi_c: { type: 'string', maxLength: 255, example: 'Terkomposisi' },
          opsi_d: { type: 'string', maxLength: 255, example: 'Duplikat' },
          kunci_jawaban: { $ref: '#/components/schemas/KunciJawabanEnum' },
        },
      },
      SoalDosen: {
        type: 'object',
        properties: {
          id_soal: { type: 'integer', example: 1 },
          id_challenge: { type: 'integer', example: 1 },
          nomor_soal: { type: 'integer', example: 1 },
          pertanyaan: { type: 'string' },
          opsi_a: { type: 'string' },
          opsi_b: { type: 'string' },
          opsi_c: { type: 'string' },
          opsi_d: { type: 'string' },
          kunci_jawaban: { $ref: '#/components/schemas/KunciJawabanEnum' },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      SoalMahasiswa: {
        type: 'object',
        description: 'Tanpa kunci_jawaban, created_at, dan updated_at.',
        properties: {
          id_soal: { type: 'integer', example: 1 },
          id_challenge: { type: 'integer', example: 1 },
          nomor_soal: { type: 'integer', example: 1 },
          pertanyaan: { type: 'string' },
          opsi_a: { type: 'string' },
          opsi_b: { type: 'string' },
          opsi_c: { type: 'string' },
          opsi_d: { type: 'string' },
        },
      },
      DistribusiPredikat: {
        type: 'object',
        properties: {
          A: { type: 'integer', example: 3 },
          AB: { type: 'integer', example: 2 },
          B: { type: 'integer', example: 1 },
          BC: { type: 'integer', example: 0 },
          C: { type: 'integer', example: 0 },
          D: { type: 'integer', example: 0 },
          E: { type: 'integer', example: 0 },
        },
      },
      ProgresItem: {
        type: 'object',
        properties: {
          id_hasil: { type: 'integer', example: 1 },
          id_challenge: { type: 'integer', example: 1 },
          judul_challenge: { type: 'string', nullable: true, example: 'Kuis Normalisasi Basis Data 1' },
          id_modul: { type: 'integer', nullable: true, example: 1 },
          judul_modul: { type: 'string', nullable: true, example: 'Normalisasi Basis Data' },
          nidn: { type: 'string', nullable: true, example: '0512088901' },
          nama_dosen: { type: 'string', nullable: true, example: 'Dosen Pengampu IBD' },
          nim: { type: 'string', example: '20240140001' },
          nama_mhs: { type: 'string', nullable: true, example: 'Bagas Satya Widhi' },
          kelas: { type: 'string', nullable: true, example: 'A' },
          skor_mentah: { type: 'number', example: 100 },
          skor_akhir: { type: 'number', example: 79 },
          jumlah_percobaan: { type: 'integer', example: 2 },
          predikat: { $ref: '#/components/schemas/PredikatEnum' },
          label_predikat: { type: 'string', nullable: true, example: 'Very good' },
          bobot_nilai: { type: 'number', example: 3.5 },
          submitted_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        },
      },
      RingkasanPerChallenge: {
        type: 'object',
        properties: {
          id_challenge: { type: 'integer', example: 1 },
          judul_challenge: { type: 'string', example: 'Kuis Normalisasi Basis Data 1' },
          id_modul: { type: 'integer', example: 1 },
          judul_modul: { type: 'string', nullable: true, example: 'Normalisasi Basis Data' },
          jumlah_peserta: { type: 'integer', example: 12 },
          rata_rata_skor_akhir: { type: 'number', example: 84.5 },
          skor_tertinggi: { type: 'number', example: 100 },
          skor_terendah: { type: 'number', example: 62.5 },
          rata_rata_percobaan: { type: 'number', example: 1.42 },
        },
      },
    },
  },
  paths: {
    '/': {
      get: {
        tags: ['Health'],
        summary: 'Health check server Questify',
        responses: {
          200: {
            description: 'Server aktif',
            content: {
              'application/json': {
                example: {
                  status: 'success',
                  message: 'Questify REST API v1.0 is running',
                },
              },
            },
          },
        },
      },
    },

    // ================= AUTH =================
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Registrasi akun pengguna baru (khusus ADMIN)',
        description:
          'Endpoint registrasi memakai field generik (`nomor_induk`, `nama_lengkap`, `kelas`). ' +
          'NIP Admin/TU pembuat diambil otomatis dari database berdasarkan JWT yang aktif.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'role', 'nomor_induk', 'nama_lengkap'],
                properties: {
                  email: { type: 'string', format: 'email', maxLength: 100 },
                  password: { type: 'string', minLength: 6, maxLength: 72 },
                  role: { $ref: '#/components/schemas/RoleEnum' },
                  nomor_induk: {
                    type: 'string',
                    description: 'Angka saja. Maks 18 digit (ADMIN/NIP), 10 digit (DOSEN/NIDN), 11 digit (MAHASISWA/NIM).',
                  },
                  nama_lengkap: {
                    type: 'string',
                    maxLength: 100,
                    description: 'Hanya huruf dan spasi tunggal (tanpa angka/gelar/simbol).',
                  },
                  kelas: {
                    type: 'string',
                    nullable: true,
                    description: 'Wajib 1 huruf kapital (A-Z) khusus role MAHASISWA.',
                  },
                },
              },
              example: {
                email: 'mhs.baru@questify.ac.id',
                password: 'password123',
                role: 'MAHASISWA',
                nomor_induk: '20240140199',
                nama_lengkap: 'Andi Pratama',
                kelas: 'B',
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Registrasi akun berhasil',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Registrasi akun berhasil.' },
                    data: {
                      type: 'object',
                      properties: {
                        id_akun: { type: 'integer', example: 4 },
                        nip_tu: { type: 'string', example: '198501012010011001' },
                        email: { type: 'string', example: 'mhs.baru@questify.ac.id' },
                        role: { $ref: '#/components/schemas/RoleEnum' },
                        profile: {
                          oneOf: [
                            { $ref: '#/components/schemas/ProfileTu' },
                            { $ref: '#/components/schemas/ProfileDosen' },
                            { $ref: '#/components/schemas/ProfileMahasiswa' },
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Input tidak valid', 'email, password, role, nomor_induk, dan nama_lengkap wajib diisi.'),
          401: errorResponse('Token tidak valid atau belum dikirim', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN atau profil TU tidak ditemukan', 'Akses ditolak. Role tidak memiliki izin.'),
          409: errorResponse('Email atau nomor induk sudah terdaftar', 'Email sudah terdaftar.'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login akun dan dapatkan pasangan JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
              },
              examples: {
                Dosen: {
                  value: { email: 'dosen@questify.ac.id', password: 'dosen123' },
                },
                Admin: {
                  value: { email: 'admin@questify.ac.id', password: 'admin123' },
                },
                Mahasiswa: {
                  value: { email: 'mahasiswa@questify.ac.id', password: 'mhs123' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Login berhasil',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Login berhasil.' },
                    data: {
                      type: 'object',
                      properties: {
                        accessToken: { type: 'string' },
                        refreshToken: { type: 'string' },
                        user: {
                          type: 'object',
                          properties: {
                            id_akun: { type: 'integer', example: 2 },
                            email: { type: 'string', example: 'dosen@questify.ac.id' },
                            role: { $ref: '#/components/schemas/RoleEnum' },
                            profile: {
                              oneOf: [
                                { $ref: '#/components/schemas/ProfileTu' },
                                { $ref: '#/components/schemas/ProfileDosen' },
                                { $ref: '#/components/schemas/ProfileMahasiswa' },
                              ],
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Email atau password kosong', 'Email dan password wajib diisi.'),
          401: errorResponse('Kredensial salah', 'Email atau password salah.'),
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Perbarui Access Token (rotasi Refresh Token atomik)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refreshToken'],
                properties: {
                  refreshToken: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Access Token berhasil diperbarui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Access Token berhasil diperbarui.' },
                    data: {
                      type: 'object',
                      properties: {
                        accessToken: { type: 'string' },
                        refreshToken: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Refresh Token tidak dikirim', 'Refresh Token wajib disertakan.'),
          401: errorResponse('Refresh Token kedaluwarsa/dicabut/tidak valid', 'Refresh Token sudah tidak berlaku atau dicabut. Silakan login kembali.'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Logout dan cabut Refresh Token (semua role)',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  refreshToken: {
                    type: 'string',
                    description: 'Opsional. Jika dikirim, refresh token ini akan dicabut di database.',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Berhasil logout',
            content: {
              'application/json': {
                example: {
                  status: 'success',
                  message: 'Berhasil Logout.',
                },
              },
            },
          },
          401: errorResponse('Token tidak valid atau belum dikirim', 'Akses ditolak. Token tidak ditemukan.'),
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ambil profil pengguna yang sedang login (semua role)',
        security: [{ BearerAuth: [] }],
        responses: {
          200: {
            description: 'Profil pengguna aktif',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        id_akun: { type: 'integer', example: 2 },
                        email: { type: 'string', example: 'dosen@questify.ac.id' },
                        role: { $ref: '#/components/schemas/RoleEnum' },
                        profile: {
                          oneOf: [
                            { $ref: '#/components/schemas/ProfileTu' },
                            { $ref: '#/components/schemas/ProfileDosen' },
                            { $ref: '#/components/schemas/ProfileMahasiswa' },
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          401: errorResponse('Token tidak valid atau belum dikirim', 'Akses ditolak. Token tidak ditemukan.'),
          404: errorResponse('Pengguna tidak ditemukan', 'Pengguna tidak ditemukan.'),
        },
      },
    },

    // ================= USERS =================
    '/api/users': {
      get: {
        tags: ['Users'],
        summary: 'Daftar & pencarian pengguna (khusus ADMIN)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'search',
            in: 'query',
            schema: { type: 'string' },
            description: 'Pencarian case-insensitive pada email, nama lengkap, atau nomor induk (NIP/NIDN/NIM).',
          },
          {
            name: 'role',
            in: 'query',
            schema: { $ref: '#/components/schemas/RoleEnum' },
            description: 'Filter berdasarkan role pengguna.',
          },
        ],
        responses: {
          200: {
            description: 'Daftar pengguna (urut id_akun DESC)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/UserFlat' },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Filter role tidak valid', 'Filter role tidak valid. Gunakan ADMIN, DOSEN, atau MAHASISWA.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN', 'Akses ditolak. Role tidak memiliki izin.'),
        },
      },
      post: {
        tags: ['Users'],
        summary: 'Tambah pengguna baru (khusus ADMIN)',
        description:
          'Berbeda dari `/api/auth/register`, endpoint ini memakai field spesifik per role:\n' +
          '- `ADMIN`: `nip`, `nama_tu`\n' +
          '- `DOSEN`: `nidn`, `nama_dosen`\n' +
          '- `MAHASISWA`: `nim`, `nama_mhs`, `kelas`',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'role'],
                properties: {
                  email: { type: 'string', format: 'email', maxLength: 100 },
                  password: { type: 'string', minLength: 6, maxLength: 72 },
                  role: { $ref: '#/components/schemas/RoleEnum' },
                  nip: { type: 'string', description: 'Khusus ADMIN (angka, maks 18 digit).' },
                  nama_tu: { type: 'string', description: 'Khusus ADMIN (huruf & spasi tunggal, maks 100).' },
                  nidn: { type: 'string', description: 'Khusus DOSEN (angka, maks 10 digit).' },
                  nama_dosen: { type: 'string', description: 'Khusus DOSEN (huruf & spasi tunggal, maks 100).' },
                  nim: { type: 'string', description: 'Khusus MAHASISWA (angka, maks 11 digit).' },
                  nama_mhs: { type: 'string', description: 'Khusus MAHASISWA (huruf & spasi tunggal, maks 100).' },
                  kelas: { type: 'string', description: 'Khusus MAHASISWA (1 huruf kapital A-Z).' },
                },
              },
              examples: {
                Mahasiswa: {
                  value: {
                    email: 'mhs2@questify.ac.id',
                    password: 'password123',
                    role: 'MAHASISWA',
                    nim: '20240140002',
                    nama_mhs: 'Siti Rahma',
                    kelas: 'A',
                  },
                },
                Dosen: {
                  value: {
                    email: 'dosen2@questify.ac.id',
                    password: 'password123',
                    role: 'DOSEN',
                    nidn: '0512088902',
                    nama_dosen: 'Budi Santoso',
                  },
                },
                Admin: {
                  value: {
                    email: 'admin2@questify.ac.id',
                    password: 'password123',
                    role: 'ADMIN',
                    nip: '198501012010011002',
                    nama_tu: 'Admin Akademik Dua',
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Pengguna berhasil ditambahkan',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Data pengguna berhasil ditambahkan.' },
                    data: { $ref: '#/components/schemas/UserFlat' },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi gagal', 'NIM wajib diisi.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN', 'Akses ditolak. Role tidak memiliki izin.'),
          409: errorResponse('Email atau nomor induk duplikat', 'Email sudah terdaftar.'),
        },
      },
    },
    '/api/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Detail pengguna berdasarkan id_akun (khusus ADMIN)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Detail pengguna',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/UserFlat' },
                  },
                },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID pengguna tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Tidak ditemukan', 'Pengguna tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Users'],
        summary: 'Perbarui data pengguna — edit parsial & pindah role (khusus ADMIN)',
        description:
          'Password bersifat opsional (jika tidak dikirim atau `""`, password lama dipertahankan). ' +
          'Jika `role` diubah, seluruh field profil untuk role baru wajib dikirim.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email', maxLength: 100 },
                  password: { type: 'string', description: 'Opsional (6-72 karakter jika diisi).' },
                  role: { $ref: '#/components/schemas/RoleEnum' },
                  nip: { type: 'string' },
                  nama_tu: { type: 'string' },
                  nidn: { type: 'string' },
                  nama_dosen: { type: 'string' },
                  nim: { type: 'string' },
                  nama_mhs: { type: 'string' },
                  kelas: { type: 'string' },
                },
              },
              example: {
                nama_mhs: 'Bagas Satya Widhi',
                kelas: 'B',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Data pengguna berhasil diperbarui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Data pengguna berhasil diperbarui.' },
                    data: { $ref: '#/components/schemas/UserFlat' },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi gagal', 'ID pengguna tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Tidak ditemukan', 'Pengguna tidak ditemukan.'),
          409: errorResponse('Konflik data unik', 'Email sudah terdaftar.'),
        },
      },
      delete: {
        tags: ['Users'],
        summary: 'Hapus pengguna berdasarkan id_akun (khusus ADMIN)',
        description: 'Admin tidak dapat menghapus akun miliknya sendiri yang sedang aktif.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Pengguna berhasil dihapus',
            content: {
              'application/json': {
                example: {
                  status: 'success',
                  message: 'Data pengguna berhasil dihapus.',
                },
              },
            },
          },
          400: errorResponse('ID tidak valid atau hapus akun sendiri', 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif digunakan.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role ADMIN', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Tidak ditemukan', 'Pengguna dengan ID 99 tidak ditemukan.'),
          409: errorResponse('Terikat relasi foreign key', 'Data tidak dapat dihapus karena masih digunakan oleh data lain.'),
        },
      },
    },

    // ================= MODULS =================
    '/api/moduls': {
      get: {
        tags: ['Moduls'],
        summary: 'Daftar & pencarian modul pembelajaran (DOSEN & MAHASISWA)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'search',
            in: 'query',
            schema: { type: 'string' },
            description: 'Cari di judul_modul, deskripsi, nama_file, atau nama_dosen.',
          },
          {
            name: 'nidn',
            in: 'query',
            schema: { type: 'string' },
            description: 'Filter exact match NIDN dosen pembuat.',
          },
        ],
        responses: {
          200: {
            description: 'Daftar modul (urut id_modul DESC)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/Modul' },
                    },
                  },
                },
              },
            },
          },
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Role tidak diizinkan', 'Akses ditolak. Role tidak memiliki izin.'),
        },
      },
      post: {
        tags: ['Moduls'],
        summary: 'Tambah modul & unggah file PDF ke Supabase Storage (khusus DOSEN)',
        description:
          'File harus berformat PDF valid (dicek magic bytes `%PDF-`). ' +
          'Batas multer 10 MB, namun untuk deployment Vercel Serverless disarankan ukuran PDF di bawah ~4 MB karena batas payload 4,5 MB.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['judul_modul', 'deskripsi', 'file'],
                properties: {
                  judul_modul: { type: 'string', maxLength: 100 },
                  deskripsi: { type: 'string' },
                  file: { type: 'string', format: 'binary', description: 'Berkas PDF (.pdf)' },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Modul berhasil ditambahkan',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Modul berhasil ditambahkan.' },
                    data: { $ref: '#/components/schemas/Modul' },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi teks atau file gagal', 'File PDF modul wajib diunggah.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role DOSEN', 'Akses ditolak. Role tidak memiliki izin.'),
          502: errorResponse('Gagal mengunggah ke Supabase Storage', 'Gagal mengunggah file PDF ke penyimpanan server.'),
        },
      },
    },
    '/api/moduls/{id}': {
      get: {
        tags: ['Moduls'],
        summary: 'Detail modul berdasarkan ID (DOSEN & MAHASISWA)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Detail modul',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/Modul' },
                  },
                },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID modul tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Role tidak diizinkan', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Modul tidak ditemukan', 'Modul tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Moduls'],
        summary: 'Perbarui modul dan/atau ganti file PDF (khusus DOSEN pemilik)',
        description:
          'Mendukung `multipart/form-data` (jika sekaligus mengganti file PDF) maupun `application/json` (jika hanya mengubah teks).',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  judul_modul: { type: 'string', maxLength: 100 },
                  deskripsi: { type: 'string' },
                  file: { type: 'string', format: 'binary', description: 'Opsional — ganti berkas PDF lama.' },
                },
              },
            },
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  judul_modul: { type: 'string', maxLength: 100 },
                  deskripsi: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Modul berhasil diperbarui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Modul berhasil diperbarui.' },
                    data: { $ref: '#/components/schemas/Modul' },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi gagal', 'ID modul tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan dosen pemilik modul', 'Anda hanya dapat mengubah modul milik Anda sendiri.'),
          404: errorResponse('Modul tidak ditemukan', 'Modul tidak ditemukan.'),
          502: errorResponse('Gagal mengunggah PDF baru', 'Gagal mengunggah file PDF ke penyimpanan server.'),
        },
      },
      delete: {
        tags: ['Moduls'],
        summary: 'Hapus modul beserta file PDF di Supabase Storage (khusus DOSEN pemilik)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Modul berhasil dihapus',
            content: {
              'application/json': {
                example: {
                  status: 'success',
                  message: 'Modul berhasil dihapus.',
                },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID modul tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan dosen pemilik modul', 'Anda hanya dapat menghapus modul milik Anda sendiri.'),
          404: errorResponse('Modul tidak ditemukan', 'Modul tidak ditemukan.'),
        },
      },
    },
    '/api/moduls/{id}/download': {
      get: {
        tags: ['Moduls'],
        summary: 'Unduh berkas PDF modul dari bucket privat Supabase (DOSEN & MAHASISWA)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Stream file PDF (Content-Disposition: attachment)',
            content: {
              'application/pdf': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID modul tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Role tidak diizinkan', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Modul atau file tidak ditemukan', 'File PDF modul tidak ditemukan di server.'),
          502: errorResponse('Gagal mengunduh dari Supabase Storage', 'Gagal mengunduh file modul.'),
        },
      },
    },

    // ================= CHALLENGES =================
    '/api/challenges': {
      get: {
        tags: ['Challenges'],
        summary: 'Daftar & pencarian challenge (DOSEN & MAHASISWA)',
        description: 'Untuk `MAHASISWA`, setiap item menyertakan field `hasil_saya` jika sudah pernah mengerjakan.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'search',
            in: 'query',
            schema: { type: 'string' },
            description: 'Cari di judul_challenge, judul_modul, atau nama_dosen.',
          },
          {
            name: 'id_modul',
            in: 'query',
            schema: { type: 'integer', minimum: 1 },
          },
          {
            name: 'nidn',
            in: 'query',
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'Daftar challenge (urut id_challenge DESC)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/ChallengeMeta' },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Filter id_modul tidak valid', 'Filter id_modul tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Role tidak diizinkan', 'Akses ditolak. Role tidak memiliki izin.'),
        },
      },
      post: {
        tags: ['Challenges'],
        summary: 'Buat challenge baru beserta daftar soal (khusus DOSEN)',
        description:
          '`judul_challenge` hanya boleh huruf, angka, dan spasi tunggal (tanpa simbol). ' +
          'Keempat opsi jawaban A-D dalam satu soal wajib berbeda (case-insensitive).',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['id_modul', 'judul_challenge', 'soal'],
                properties: {
                  id_modul: { type: 'integer', minimum: 1 },
                  judul_challenge: { type: 'string', maxLength: 100 },
                  soal: {
                    type: 'array',
                    minItems: 1,
                    items: { $ref: '#/components/schemas/SoalInput' },
                  },
                },
              },
              example: {
                id_modul: 1,
                judul_challenge: 'Kuis Normalisasi Basis Data 1',
                soal: [
                  {
                    nomor_soal: 1,
                    pertanyaan: 'Bentuk normal pertama (1NF) mensyaratkan setiap kolom bersifat?',
                    opsi_a: 'Atomik',
                    opsi_b: 'Redundan',
                    opsi_c: 'Terkomposisi',
                    opsi_d: 'Duplikat',
                    kunci_jawaban: 'A',
                  },
                  {
                    nomor_soal: 2,
                    pertanyaan: 'Perintah SQL untuk menambah baris data baru adalah?',
                    opsi_a: 'SELECT',
                    opsi_b: 'INSERT',
                    opsi_c: 'UPDATE',
                    opsi_d: 'DELETE',
                    kunci_jawaban: 'B',
                  },
                ],
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Challenge beserta soal berhasil dibuat',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Challenge beserta daftar soal berhasil dibuat.' },
                    data: {
                      allOf: [
                        { $ref: '#/components/schemas/ChallengeMeta' },
                        {
                          type: 'object',
                          properties: {
                            soal: {
                              type: 'array',
                              items: { $ref: '#/components/schemas/SoalDosen' },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi gagal', 'Daftar soal wajib berupa array dan minimal berisi 1 soal.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role DOSEN', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Modul tidak ditemukan', 'Modul yang dipilih tidak ditemukan.'),
        },
      },
    },
    '/api/challenges/{id}': {
      get: {
        tags: ['Challenges'],
        summary: 'Detail challenge beserta soal (DOSEN & MAHASISWA)',
        description:
          'Role `DOSEN` menerima `kunci_jawaban` pada setiap soal. Role `MAHASISWA` **tidak** menerima `kunci_jawaban`, dan mendapat `hasil_saya`.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Detail challenge & soal sesuai role',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      allOf: [
                        { $ref: '#/components/schemas/ChallengeMeta' },
                        {
                          type: 'object',
                          properties: {
                            soal: {
                              type: 'array',
                              items: {
                                oneOf: [
                                  { $ref: '#/components/schemas/SoalDosen' },
                                  { $ref: '#/components/schemas/SoalMahasiswa' },
                                ],
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID challenge tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Role tidak diizinkan', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Challenge tidak ditemukan', 'Challenge tidak ditemukan.'),
        },
      },
      put: {
        tags: ['Challenges'],
        summary: 'Perbarui metadata dan/atau ganti seluruh soal challenge (khusus DOSEN pemilik)',
        description: 'Minimal kirim salah satu dari `id_modul`, `judul_challenge`, atau `soal`. Jika `soal` dikirim, soal lama diganti penuh dalam satu transaksi.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  id_modul: { type: 'integer', minimum: 1 },
                  judul_challenge: { type: 'string', maxLength: 100 },
                  soal: {
                    type: 'array',
                    minItems: 1,
                    items: { $ref: '#/components/schemas/SoalInput' },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Challenge berhasil diperbarui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Challenge berhasil diperbarui.' },
                    data: {
                      allOf: [
                        { $ref: '#/components/schemas/ChallengeMeta' },
                        {
                          type: 'object',
                          properties: {
                            soal: {
                              type: 'array',
                              items: { $ref: '#/components/schemas/SoalDosen' },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Validasi gagal', 'Minimal satu field (id_modul, judul_challenge, atau soal) harus dikirim.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan dosen pemilik challenge', 'Anda hanya dapat mengubah challenge milik Anda sendiri.'),
          404: errorResponse('Challenge atau modul tujuan tidak ditemukan', 'Challenge tidak ditemukan.'),
        },
      },
      delete: {
        tags: ['Challenges'],
        summary: 'Hapus challenge (khusus DOSEN pemilik)',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        responses: {
          200: {
            description: 'Challenge berhasil dihapus',
            content: {
              'application/json': {
                example: {
                  status: 'success',
                  message: 'Challenge berhasil dihapus.',
                },
              },
            },
          },
          400: errorResponse('ID tidak valid', 'ID challenge tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan dosen pemilik challenge', 'Anda hanya dapat menghapus challenge milik Anda sendiri.'),
          404: errorResponse('Challenge tidak ditemukan', 'Challenge tidak ditemukan.'),
        },
      },
    },
    '/api/challenges/{id}/submit': {
      post: {
        tags: ['Challenges'],
        summary: 'Kirim jawaban challenge dan hitung nilai otomatis (khusus MAHASISWA)',
        description:
          'Trigger PostgreSQL otomatis menghitung `jumlah_percobaan`, penalti `skor_akhir` (mis. percobaan ke-1 pengali 1.00, ke-2 pengali 0.79), `predikat`, dan `bobot_nilai`.',
        security: [{ BearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['jawaban'],
                properties: {
                  jawaban: {
                    type: 'array',
                    minItems: 1,
                    items: {
                      type: 'object',
                      required: ['id_soal', 'jawaban'],
                      properties: {
                        id_soal: { type: 'integer', minimum: 1, example: 1 },
                        jawaban: { $ref: '#/components/schemas/KunciJawabanEnum' },
                      },
                    },
                  },
                },
              },
              example: {
                jawaban: [
                  { id_soal: 1, jawaban: 'A' },
                  { id_soal: 2, jawaban: 'B' },
                ],
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Jawaban berhasil dinilai',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    message: { type: 'string', example: 'Jawaban challenge berhasil dikirim dan dinilai.' },
                    data: {
                      allOf: [
                        {
                          type: 'object',
                          properties: {
                            id_challenge: { type: 'integer', example: 1 },
                            judul_challenge: { type: 'string', example: 'Kuis Normalisasi Basis Data 1' },
                            nim: { type: 'string', example: '20240140001' },
                            total_soal: { type: 'integer', example: 2 },
                            jumlah_benar: { type: 'integer', example: 2 },
                          },
                        },
                        { $ref: '#/components/schemas/HasilRingkas' },
                      ],
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Format jawaban tidak valid atau challenge belum memiliki soal', 'Format body wajib berisi array "jawaban" yang tidak kosong.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role MAHASISWA', 'Akses ditolak. Role tidak memiliki izin.'),
          404: errorResponse('Challenge tidak ditemukan', 'Challenge tidak ditemukan.'),
        },
      },
    },

    // ================= ANALYTICS =================
    '/api/analytics/progress': {
      get: {
        tags: ['Analytics'],
        summary: 'Analitik progres seluruh mahasiswa pada challenge milik dosen (khusus DOSEN)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id_challenge', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'id_modul', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'kelas', in: 'query', schema: { type: 'string', pattern: '^[A-Z]$' }, description: '1 huruf kapital A-Z' },
          { name: 'predikat', in: 'query', schema: { $ref: '#/components/schemas/PredikatEnum' } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Cari di nim, nama_mhs, judul_challenge, atau judul_modul.' },
        ],
        responses: {
          200: {
            description: 'Ringkasan dan detail progres kelas',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        ringkasan_keseluruhan: {
                          type: 'object',
                          properties: {
                            total_pengumpulan: { type: 'integer', example: 6 },
                            total_mahasiswa_unik: { type: 'integer', example: 5 },
                            rata_rata_skor_akhir: { type: 'number', example: 85.25 },
                            rata_rata_bobot: { type: 'number', example: 3.58 },
                            distribusi_predikat: { $ref: '#/components/schemas/DistribusiPredikat' },
                          },
                        },
                        ringkasan_per_challenge: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/RingkasanPerChallenge' },
                        },
                        detail_progres: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/ProgresItem' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Filter tidak valid', 'Filter predikat tidak valid. Gunakan A, AB, B, BC, C, D, atau E.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role DOSEN', 'Akses ditolak. Role tidak memiliki izin.'),
        },
      },
    },
    '/api/analytics/my-progress': {
      get: {
        tags: ['Analytics'],
        summary: 'Riwayat dan ringkasan nilai pribadi (khusus MAHASISWA)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'id_challenge', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'id_modul', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Cari di judul_challenge atau judul_modul.' },
        ],
        responses: {
          200: {
            description: 'Ringkasan dan riwayat nilai pribadi mahasiswa',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        ringkasan: {
                          type: 'object',
                          properties: {
                            total_challenge_tersedia: { type: 'integer', example: 4 },
                            total_challenge_dikerjakan: { type: 'integer', example: 2 },
                            rata_rata_skor_akhir: { type: 'number', example: 89.5 },
                            rata_rata_bobot: { type: 'number', example: 3.75 },
                            skor_tertinggi: { type: 'number', example: 100 },
                            distribusi_predikat: { $ref: '#/components/schemas/DistribusiPredikat' },
                          },
                        },
                        riwayat: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/ProgresItem' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse('Filter tidak valid', 'Filter id_challenge tidak valid.'),
          401: errorResponse('Belum terautentikasi', 'Akses ditolak. Token tidak ditemukan.'),
          403: errorResponse('Bukan role MAHASISWA', 'Akses ditolak. Role tidak memiliki izin.'),
        },
      },
    },
  },
};

module.exports = openapiSpec;