const { Telegraf, Markup } = require('telegraf');

function appUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN;
  return '';
}

function startBot() {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.log("BOT_TOKEN topilmadi: bot ishga tushmadi (veb-ilova ishlayveradi).");
    return null;
  }

  const bot = new Telegraf(token);
  const url = appUrl();

  const openApp = (ctx) => {
    if (!url) {
      return ctx.reply("Ilova manzili hali sozlanmagan. Administrator Railway'da Domain yaratishi kerak.");
    }
    return ctx.reply(
      'Davomat ilovasini ochish uchun tugmani bosing 👇',
      Markup.inlineKeyboard([[Markup.button.webApp('📱 Ilovani ochish', url)]])
    );
  };

  bot.start(async (ctx) => {
    await ctx.reply(
      `Salom, ${ctx.from.first_name || ''}! 👋\n` +
      "Bu maktab davomati boti. Ilovaga administrator bergan login va parol bilan kirasiz."
    );
    return openApp(ctx);
  });
  bot.command('app', openApp);
  bot.on('text', openApp);

  bot.catch((err) => console.error('Bot xatosi:', err));

  if (url) {
    bot.telegram
      .setChatMenuButton({ menuButton: { type: 'web_app', text: 'Ilova', web_app: { url } } })
      .catch((e) => console.warn('Menyu tugmasi o\'rnatilmadi:', e.message));
  }
  bot.telegram.setMyCommands([{ command: 'app', description: 'Davomat ilovasini ochish' }]).catch(() => {});

  bot.telegram.getMe().then((me) => console.log(`Bot ishga tushdi: @${me.username}`)).catch(() => {});
  bot.launch({ dropPendingUpdates: true }).catch((err) => {
    console.error('Bot ishga tushmadi (token noto\'grimi?):', err.message);
  });

  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
  return bot;
}

module.exports = { startBot };
