-- 1. Fungsi Trigger Otomatis Pembaruan Timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Tabel akun
CREATE TABLE akun (
    id_akun SERIAL PRIMARY KEY,
    id_tu INTEGER NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('MAHASISWA', 'DOSEN', 'ADMIN')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Tabel tu (Tata Usaha / Admin)
CREATE TABLE tu (
    id_tu SERIAL PRIMARY KEY,
    id_akun INTEGER UNIQUE NOT NULL,
    nip VARCHAR(30) UNIQUE NOT NULL,
    nama_tu VARCHAR(100) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tu_akun FOREIGN KEY (id_akun)
        REFERENCES akun(id_akun) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE akun
    ADD CONSTRAINT fk_akun_tu FOREIGN KEY (id_tu)
    REFERENCES tu(id_tu) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

-- 4. Tabel dosen
CREATE TABLE dosen (
    id_dosen SERIAL PRIMARY KEY,
    id_akun INTEGER UNIQUE NOT NULL,
    nidn VARCHAR(20) UNIQUE NOT NULL,
    nama_dosen VARCHAR(100) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_dosen_akun FOREIGN KEY (id_akun)
        REFERENCES akun(id_akun) ON DELETE CASCADE
);

-- 5. Tabel mahasiswa (id_dosen DEFAULT 1 mengacu pada dosen utama hasil seeding)
CREATE TABLE mahasiswa (
    id_mhs SERIAL PRIMARY KEY,
    id_akun INTEGER UNIQUE NOT NULL,
    id_dosen INTEGER NOT NULL DEFAULT 1,
    nim VARCHAR(20) UNIQUE NOT NULL,
    nama_mhs VARCHAR(100) NOT NULL,
    kelas VARCHAR(20) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mahasiswa_akun FOREIGN KEY (id_akun)
        REFERENCES akun(id_akun) ON DELETE CASCADE,
    CONSTRAINT fk_mahasiswa_dosen FOREIGN KEY (id_dosen)
        REFERENCES dosen(id_dosen) ON DELETE RESTRICT
);

-- 6. Tabel modul
CREATE TABLE modul (
    id_modul SERIAL PRIMARY KEY,
    id_dosen INTEGER NOT NULL,
    judul_modul VARCHAR(150) NOT NULL,
    deskripsi TEXT NOT NULL,
    nama_file VARCHAR(255) NOT NULL,
    file_path VARCHAR(255) NOT NULL,
    ukuran_file BIGINT NOT NULL CHECK (ukuran_file > 0 AND ukuran_file <= 10485760),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_modul_dosen FOREIGN KEY (id_dosen)
        REFERENCES dosen(id_dosen) ON DELETE RESTRICT
);

-- 7. Tabel challenge
CREATE TABLE challenge (
    id_challenge SERIAL PRIMARY KEY,
    id_modul INTEGER NOT NULL,
    id_dosen INTEGER NOT NULL,
    id_mhs INTEGER NULL,
    judul_challenge VARCHAR(150) NOT NULL,
    daftar_soal JSONB NOT NULL,
    kunci_jawaban JSONB NOT NULL,
    batas_skor_a DECIMAL(5,2) NOT NULL DEFAULT 85.00,
    batas_skor_b DECIMAL(5,2) NOT NULL DEFAULT 70.00,
    batas_skor_c DECIMAL(5,2) NOT NULL DEFAULT 55.00,
    skor_mentah DECIMAL(5,2) NULL DEFAULT 0.00,
    skor_akhir DECIMAL(5,2) NULL DEFAULT 0.00,
    jumlah_percobaan INTEGER NOT NULL DEFAULT 0 CHECK (jumlah_percobaan >= 0),
    predikat VARCHAR(2) NULL CHECK (predikat IN ('A', 'B', 'C', 'D', 'E')),
    submitted_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_batas_skor CHECK (batas_skor_a > batas_skor_b AND batas_skor_b > batas_skor_c AND batas_skor_c > 0),
    CONSTRAINT fk_challenge_modul FOREIGN KEY (id_modul)
        REFERENCES modul(id_modul) ON DELETE CASCADE,
    CONSTRAINT fk_challenge_dosen FOREIGN KEY (id_dosen)
        REFERENCES dosen(id_dosen) ON DELETE RESTRICT,
    CONSTRAINT fk_challenge_mahasiswa FOREIGN KEY (id_mhs)
        REFERENCES mahasiswa(id_mhs) ON DELETE SET NULL
);

-- 8. Pasang Trigger updated_at untuk Keenam Tabel
CREATE TRIGGER trg_akun_updated_at BEFORE UPDATE ON akun FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_tu_updated_at BEFORE UPDATE ON tu FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_dosen_updated_at BEFORE UPDATE ON dosen FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_mahasiswa_updated_at BEFORE UPDATE ON mahasiswa FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_modul_updated_at BEFORE UPDATE ON modul FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trg_challenge_updated_at BEFORE UPDATE ON challenge FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();