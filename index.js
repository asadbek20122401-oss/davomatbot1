const db = require('./db');
const auth = require('./auth');
const { createApp } = require('./server');
const { startBot } = require('./bot');

async function ensureAdmin() {
  const login = (process.env.ADMIN_LOGIN || 'admin').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const exists = await db.hasAdmin();
  // ADMIN_PASSWORD faqat birinchi yaratishda ishlatiladi. Ilovada o'zgartirilgan
  // login-parol qayta ishga tushganda bekor bo'lmaydi.
  // Parolni unutsangiz: Railway'da ADMIN_RESET=true qo'ying, kirgach o'chiring.
  if (!exists || process.env.ADMIN_RESET === 'true') {
    if (!password) {
      console.error("ADMIN_PASSWORD o'rnatilmagan. Railway > Variables ga ADMIN_PASSWORD qo'shing.");
      process.exit(1);
    }
    await db.upsertAdmin(login, await auth.hashPassword(password), 'Administrator');
    console.log(`Administrator tayyor. Login: ${login}`);
  } else {
    console.log('Administrator bazada mavjud (login-parol ilovada boshqariladi).');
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
