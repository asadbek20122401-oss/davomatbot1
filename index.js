const db = require('./db');
const auth = require('./auth');
const { createApp } = require('./server');
const { startBot } = require('./bot');

// ADMIN_PASSWORD faqat administrator hali yo'q bo'lgan birinchi ishga tushishda ishlatiladi.
// Keyin login va parolni ilovaning "Profil" oynasidan o'zgartirasiz.
// Parol esdan chiqsa: ADMIN_RESET=true, ADMIN_LOGIN va ADMIN_PASSWORD ni yozib qayta ishga tushiring.
async function ensureAdmin() {
  const login = (process.env.ADMIN_LOGIN || 'admin').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const admin = await db.firstAdmin();

  if (!admin) {
    if (!password) {
      console.error("ADMIN_PASSWORD o'rnatilmagan. Railway > Variables ga ADMIN_PASSWORD qo'shing.");
      process.exit(1);
    }
    await db.createUser({ login, passwordHash: await auth.hashPassword(password), fullName: 'Administrator', role: 'admin' });
    console.log(`Administrator yaratildi. Login: ${login}`);
  } else if (process.env.ADMIN_RESET === 'true' && password) {
    await db.updateAccount(admin.id, { login, passwordHash: await auth.hashPassword(password) });
    console.log(`Administrator login va paroli tiklandi. Login: ${login}. ADMIN_RESET o'zgaruvchisini o'chiring!`);
  } else {
    console.log(`Administrator mavjud. Login: ${admin.login}`);
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL o'rnatilmagan. Railway da PostgreSQL qo'shib, Variables ga DATABASE_URL yozing.");
    process.exit(1);
  }
  await db.init();
  await ensureAdmin();

  const port = process.env.PORT || 3000;
  createApp().listen(port, '0.0.0.0', () => console.log(`Ilova ishga tushdi: port ${port}`));
  startBot();
}

main().catch((e) => {
  console.error('Ishga tushmadi:', e.message);
  process.exit(1);
});
