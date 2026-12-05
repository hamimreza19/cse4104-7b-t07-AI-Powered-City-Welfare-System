require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

// Approximate centre points for map markers (adjust later if needed)
const areas = [
  { nameEn: 'Khulna Sadar', nameBn: 'খুলনা সদর', latitude: 22.8456, longitude: 89.5403 },
  { nameEn: 'Sonadanga', nameBn: 'সোনাডাঙ্গা', latitude: 22.807, longitude: 89.529 },
  { nameEn: 'Boyra', nameBn: 'বয়রা', latitude: 22.826, longitude: 89.549 },
  { nameEn: 'Daulatpur', nameBn: 'দৌলতপুর', latitude: 22.87, longitude: 89.513 },
  { nameEn: 'Khalishpur', nameBn: 'খালিশপুর', latitude: 22.824, longitude: 89.512 },
  { nameEn: 'Dakhin Khan', nameBn: 'দক্ষিণ খান', latitude: 22.768, longitude: 89.57 },
  { nameEn: 'Khan Jahan Ali', nameBn: 'খানজাহান আলী', latitude: 22.786, longitude: 89.56 },
  { nameEn: 'Labanchora', nameBn: 'লবণচরা', latitude: 22.79, longitude: 89.51 },
  { nameEn: 'Rupsha', nameBn: 'রূপসা', latitude: 22.775, longitude: 89.58 },
];

const authorities = [
  { name: 'Electricity Authority (Khulna)', type: 'electricity', contactEmail: null },
  { name: 'Khulna City Corporation', type: 'city_corporation', contactEmail: null },
];

// In the ER diagram areas.name_en and authorities.name are not unique,
// so we look the row up first. Running the seed twice never creates duplicates.
async function ensureArea(data) {
  const found = await prisma.area.findFirst({ where: { nameEn: data.nameEn }, select: { id: true } });
  if (found) return prisma.area.update({ where: { id: found.id }, data });
  return prisma.area.create({ data });
}

async function ensureAuthority(data) {
  const found = await prisma.authority.findFirst({ where: { name: data.name }, select: { id: true } });
  if (found) return prisma.authority.update({ where: { id: found.id }, data });
  return prisma.authority.create({ data });
}

async function main() {
  const rounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;

  for (const a of areas) await ensureArea(a);
  for (const a of authorities) await ensureAuthority(a);

  // DEVELOPMENT accounts only (synthetic data, NFR-35). Change passwords before the final demo.
  const users = [
    { fullName: 'System Admin', email: 'admin@khulna-welfare.test', role: 'administrator', password: 'Admin@12345' },
    { fullName: 'Demo Moderator', email: 'moderator@khulna-welfare.test', role: 'moderator', password: 'Moderator@12345' },
    { fullName: 'Demo Citizen', email: 'citizen@khulna-welfare.test', role: 'citizen', password: 'Citizen@12345' },
  ];

  for (const u of users) {
    const passwordHash = await bcrypt.hash(u.password, rounds);
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        passwordHash,
        preferredLanguage: 'en',
      },
    });
  }

  console.log('Seed complete: areas, authorities and demo users created.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());