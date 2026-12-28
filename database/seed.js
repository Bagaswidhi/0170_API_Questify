require('dotenv').config();
const bcrypt = require('bcryptjs');
const { sequelize, Akun, Tu, Dosen, Mahasiswa } = require('../src/models');

const ADMIN_NIP_DEFAULT = '198501012010011001';

async function seed() {
  try {
    await sequelize.authenticate();

    await sequelize.transaction(async (t) => {
      let adminNip = ADMIN_NIP_DEFAULT;

      const daftarSeed = [
        {
          email: 'admin@questify.ac.id',
          password: 'admin123',
          role: 'ADMIN',
          nomor_induk: ADMIN_NIP_DEFAULT,
          nama_lengkap: 'Staf Tata Usaha IBD', // huruf & spasi tunggal saja
          kelas: null,
        },
        {
          email: 'dosen@questify.ac.id',
          password: 'dosen123',
          role: 'DOSEN',
          nomor_induk: '0512088901',
          nama_lengkap: 'Dosen Pengampu IBD', // tanpa gelar/tanda baca sesuai CHECK
          kelas: null,
        },
        {
          email: 'mahasiswa@questify.ac.id',
          password: 'mhs123',
          role: 'MAHASISWA',
          nomor_induk: '20240140001',
          nama_lengkap: 'Bagas Satya Widhi',
          kelas: 'A', // tepat 1 huruf kapital sesuai CHECK & CHAR(1)
        },
      ];

      for (const user of daftarSeed) {
        const existing = await Akun.findOne({
          where: sequelize.where(
            sequelize.fn('LOWER', sequelize.col('Akun.email')),
            user.email.toLowerCase()
          ),
          include: [
            { model: Tu, as: 'profilTu', attributes: ['nip'], required: false },
          ],
          transaction: t,
        });

        if (existing) {
          if (user.role === 'ADMIN' && existing.profilTu?.nip) {
            adminNip = existing.profilTu.nip;
          }
          console.log(`Lewati ${user.email} (sudah terdaftar).`);
          continue;
        }

        const hashedPassword = await bcrypt.hash(user.password, 10);

        const akunBaru = await Akun.create(
          {
            // Admin pertama diset null dulu agar tidak bentrok dengan FK akun.nip_tu -> tu.nip
            nip_tu: adminNip,
            email: user.email.toLowerCase(),
            password: hashedPassword,
            role: user.role,
          },
          { transaction: t }
        );

        if (user.role === 'ADMIN') {
          await Tu.create(
            {
              nip: user.nomor_induk,
              id_akun: akunBaru.id_akun,
              nama_tu: user.nama_lengkap,
            },
            { transaction: t }
          );
          await akunBaru.update({ nip_tu: user.nomor_induk }, { transaction: t });
          adminNip = user.nomor_induk;
        } else if (user.role === 'DOSEN') {
          await Dosen.create(
            {
              nidn: user.nomor_induk,
              id_akun: akunBaru.id_akun,
              nama_dosen: user.nama_lengkap,
            },
            { transaction: t }
          );
        } else if (user.role === 'MAHASISWA') {
          await Mahasiswa.create(
            {
              nim: user.nomor_induk,
              id_akun: akunBaru.id_akun,
              nama_mhs: user.nama_lengkap,
              kelas: user.kelas,
            },
            { transaction: t }
          );
        }

        console.log(`Berhasil seed ${user.role}: ${user.email}`);
      }
    });

    console.log('Seeding awal selesai.');
  } catch (err) {
    console.error('Gagal melakukan seeding:', err);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

seed();