const db = require('./db');
const { startBot } = require('./bot');

if (!process.env.BOT_TOKEN) {
  console.error('BOT_TOKEN o\'rnatilmagan. Railway > Variables ga qo\'shing.');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL o\'rnatilmagan. Railway da PostgreSQL qo\'shing.');
  process.exit(1);
}

db.init()
  .then(() => startBot(db))
  .catch((e) => {
    console.error('Ishga tushmadi:', e.message);
    process.exit(1);
  });
