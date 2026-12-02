const { Telegraf, Markup } = require('telegraf');

const ICON = { present: '✅', absent: '❌', late: '🕒' };
const MENU_ATT = '📋 Davomat';
const MENU_REP = '📊 Hisobot';
const MENU_ADM = '⚙️ Sinflar';
const MENU_TEXTS = new Set([MENU_ATT, MENU_REP, MENU_ADM]);

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const ids = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

function startBot(db) {
  const bot = new Telegraf(process.env.BOT_TOKEN);
  const admins = ids(process.env.ADMIN_IDS);
  const teachers = ids(process.env.TEACHER_IDS);
  const isAdmin = (ctx) => admins.includes(String(ctx.from?.id));
  const isStaff = (ctx) => isAdmin(ctx) || teachers.includes(String(ctx.from?.id));

  // Matn kutilayotgan foydalanuvchilar: userId -> { type, classId }
  const waiting = new Map();

  const menu = (ctx) =>
    Markup.keyboard(
      isAdmin(ctx) ? [[MENU_ATT, MENU_REP], [MENU_ADM]] : [[MENU_ATT, MENU_REP]]
    ).resize();

  async function edit(ctx, text, extra) {
    try {
      await ctx.editMessageText(text, { parse_mode: 'HTML', ...extra });
    } catch (e) {
      const msg = e.description || e.message || '';
      if (!/not modified/i.test(msg)) throw e;
    }
  }

  async function sendLong(ctx, text) {
    const parts = [];
    let cur = '';
    for (const line of text.split('\n')) {
      if ((cur + '\n' + line).length > 3800) { parts.push(cur); cur = line; }
      else cur = cur ? cur + '\n' + line : line;
    }
    if (cur) parts.push(cur);
    for (const p of parts) await ctx.reply(p, { parse_mode: 'HTML' });
  }

  // ---------- Ruxsat ----------
  bot.start(async (ctx) => {
    const ok = isStaff(ctx);
    await ctx.reply(
      `Salom, ${esc(ctx.from.first_name || '')}! 👋\n` +
      `Sizning Telegram ID: <code>${ctx.from.id}</code>\n\n` +
      (ok ? 'Menyudan tanlang 👇' : "Sizga hozircha ruxsat yo'q. Shu ID ni administratorga yuboring."),
      { parse_mode: 'HTML', ...(ok ? menu(ctx) : {}) }
    );
  });

  bot.use(async (ctx, next) => {
    if (!isStaff(ctx)) {
      if (ctx.callbackQuery) return ctx.answerCbQuery("Ruxsat yo'q");
      return ctx.reply("Ruxsat yo'q. /start bosib ID ni administratorga yuboring.");
    }
    return next();
  });

  // Menyu yoki buyruq bosilsa, kutilayotgan matn bekor qilinadi
  bot.use((ctx, next) => {
    const t = ctx.message?.text;
    if (t && (t.startsWith('/') || MENU_TEXTS.has(t))) waiting.delete(ctx.from.id);
    return next();
  });

  const adminOnly = (fn) => async (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Faqat administrator uchun');
    return fn(ctx);
  };

  // ---------- Davomat ----------
  async function pickClassKeyboard(prefix) {
    const classes = await db.listClasses();
    if (!classes.length) return null;
    return Markup.inlineKeyboard(
      classes.map((c) => [Markup.button.callback(`${c.name}  (${c.students})`, `${prefix}:${c.id}`)])
    );
  }

  async function attendanceView(classId) {
    const date = db.today();
    const cls = await db.getClass(classId);
    if (!cls) return null;
    await db.ensureDefault(classId, date);
    const rows = await db.getAttendance(classId, date);
    if (!rows.length) {
      return {
        text: `📋 <b>${esc(cls.name)}</b>\n\nBu sinfda o'quvchi yo'q.`,
        markup: Markup.inlineKeyboard([[Markup.button.callback('⬅️ Sinflar', 'a:list')]]),
      };
    }
    const c = { present: 0, absent: 0, late: 0 };
    rows.forEach((r) => { c[r.status]++; });
    const kb = rows.map((r) => [
      Markup.button.callback(`${ICON[r.status]} ${r.full_name}`, `t:${r.id}:${classId}`),
    ]);
    kb.push([Markup.button.callback('✅ Hammasi keldi', `all:${classId}`)]);
    kb.push([Markup.button.callback('⬅️ Sinflar', 'a:list')]);
    const text =
      `📋 <b>${esc(cls.name)}</b> — ${date}\n` +
      `✅ ${c.present}   ❌ ${c.absent}   🕒 ${c.late}\n\n` +
      `Hamma avtomatik ✅ turadi. Ism ustiga bosing:\n✅ keldi → ❌ kelmadi → 🕒 kechikdi → ✅`;
    return { text, markup: Markup.inlineKeyboard(kb) };
  }

  async function showClassPicker(ctx) {
    const kb = await pickClassKeyboard('a');
    if (!kb) {
      return ctx.reply(
        isAdmin(ctx)
          ? "Hali sinflar yo'q. «⚙️ Sinflar» orqali sinf qo'shing."
          : "Hali sinflar yo'q. Administratorga murojaat qiling."
      );
    }
    return ctx.reply('Sinfni tanlang:', kb);
  }
  bot.command('davomat', showClassPicker);
  bot.hears(MENU_ATT, showClassPicker);

  bot.action('a:list', async (ctx) => {
    const kb = await pickClassKeyboard('a');
    if (!kb) await edit(ctx, "Hali sinflar yo'q.");
    else await edit(ctx, 'Sinfni tanlang:', kb);
    return ctx.answerCbQuery();
  });

  bot.action(/^a:(\d+)$/, async (ctx) => {
    const v = await attendanceView(Number(ctx.match[1]));
    if (!v) return ctx.answerCbQuery('Sinf topilmadi');
    await edit(ctx, v.text, v.markup);
    return ctx.answerCbQuery();
  });

  bot.action(/^t:(\d+):(\d+)$/, async (ctx) => {
    await db.cycleStatus(Number(ctx.match[1]), db.today());
    const v = await attendanceView(Number(ctx.match[2]));
    if (v) await edit(ctx, v.text, v.markup);
    return ctx.answerCbQuery();
  });

  bot.action(/^all:(\d+)$/, async (ctx) => {
    await db.markAll(Number(ctx.match[1]), db.today(), 'present');
    const v = await attendanceView(Number(ctx.match[1]));
    if (v) await edit(ctx, v.text, v.markup);
    return ctx.answerCbQuery('Hammasi keldi deb belgilandi');
  });

  // ---------- Hisobot ----------
  async function reportText(date) {
    const rep = await db.report(date);
    if (!rep.length) return "Sinflar yo'q.";
    let tot = { total: 0, present: 0, absent: 0, late: 0 };
    let out = `📊 <b>Hisobot — ${date}</b>\n`;
    for (const r of rep) {
      tot.total += r.total; tot.present += r.present; tot.absent += r.absent; tot.late += r.late;
      out += `\n<b>${esc(r.class_name)}</b>: ${r.present + r.late}/${r.total} qatnashdi`;
      if (r.unmarked) out += ` (belgilanmagan: ${r.unmarked})`;
      if (r.absent_names.length) out += `\n   ❌ ${r.absent_names.map(esc).join(', ')}`;
      if (r.late_names.length) out += `\n   🕒 ${r.late_names.map(esc).join(', ')}`;
    }
    out += `\n\n<b>Jami:</b> ${tot.total} · ✅ ${tot.present} · ❌ ${tot.absent} · 🕒 ${tot.late}`;
    return out;
  }

  const showReport = async (ctx) => {
    const arg = (ctx.message.text.split(/\s+/)[1] || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : db.today();
    return sendLong(ctx, await reportText(date));
  };
  bot.command('hisobot', showReport);
  bot.hears(MENU_REP, showReport);

  // ---------- Sinflar va o'quvchilar (admin) ----------
  async function classesPanel() {
    const classes = await db.listClasses();
    const kb = classes.map((c) => [Markup.button.callback(`${c.name}  (${c.students})`, `m:${c.id}`)]);
    kb.push([Markup.button.callback("➕ Sinf qo'shish", 'm:add')]);
    return {
      text: classes.length ? '⚙️ <b>Sinflar</b>\nSinfni tanlang yoki yangisini qo\'shing:' : "⚙️ <b>Sinflar</b>\nHali sinf yo'q. Birinchisini qo'shing:",
      markup: Markup.inlineKeyboard(kb),
    };
  }

  async function classPanel(classId) {
    const cls = await db.getClass(classId);
    if (!cls) return null;
    const students = await db.listStudents(classId);
    return {
      text: `⚙️ <b>${esc(cls.name)}</b> — ${students.length} ta o'quvchi`,
      markup: Markup.inlineKeyboard([
        [Markup.button.callback("➕ O'quvchilar qo'shish", `s:add:${classId}`)],
        [Markup.button.callback("👥 Ro'yxat / o'chirish", `s:list:${classId}`)],
        [Markup.button.callback("🗑 Sinfni o'chirish", `c:del:${classId}`)],
        [Markup.button.callback('⬅️ Sinflar', 'm:list')],
      ]),
    };
  }

  const showClasses = async (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply('Bu bo\'lim faqat administrator uchun.');
    const p = await classesPanel();
    return ctx.reply(p.text, { parse_mode: 'HTML', ...p.markup });
  };
  bot.command('sinflar', showClasses);
  bot.hears(MENU_ADM, showClasses);

  bot.action('m:list', adminOnly(async (ctx) => {
    const p = await classesPanel();
    await edit(ctx, p.text, p.markup);
    return ctx.answerCbQuery();
  }));

  bot.action('m:add', adminOnly(async (ctx) => {
    waiting.set(ctx.from.id, { type: 'class' });
    await ctx.reply('Yangi sinf nomini yozing (masalan: 5-A).\nBekor qilish: /bekor');
    return ctx.answerCbQuery();
  }));

  bot.action(/^m:(\d+)$/, adminOnly(async (ctx) => {
    const p = await classPanel(Number(ctx.match[1]));
    if (!p) return ctx.answerCbQuery('Sinf topilmadi');
    await edit(ctx, p.text, p.markup);
    return ctx.answerCbQuery();
  }));

  bot.action(/^s:add:(\d+)$/, adminOnly(async (ctx) => {
    waiting.set(ctx.from.id, { type: 'students', classId: Number(ctx.match[1]) });
    await ctx.reply(
      "O'quvchilar ismini yozing, har qatorga bittadan:\n\nAliyev Vali\nKarimova Zilola\n\nBekor qilish: /bekor"
    );
    return ctx.answerCbQuery();
  }));

  async function studentList(classId) {
    const cls = await db.getClass(classId);
    if (!cls) return null;
    const students = await db.listStudents(classId);
    const kb = students.map((s) => [Markup.button.callback(`🗑 ${s.full_name}`, `ds:${s.id}:${classId}`)]);
    kb.push([Markup.button.callback('⬅️ Orqaga', `m:${classId}`)]);
    return {
      text: students.length
        ? `👥 <b>${esc(cls.name)}</b>\nO'chirish uchun ism ustiga bosing:`
        : `👥 <b>${esc(cls.name)}</b>\nO'quvchilar yo'q.`,
      markup: Markup.inlineKeyboard(kb),
    };
  }

  bot.action(/^s:list:(\d+)$/, adminOnly(async (ctx) => {
    const p = await studentList(Number(ctx.match[1]));
    if (!p) return ctx.answerCbQuery('Sinf topilmadi');
    await edit(ctx, p.text, p.markup);
    return ctx.answerCbQuery();
  }));

  bot.action(/^ds:(\d+):(\d+)$/, adminOnly(async (ctx) => {
    await db.delStudent(Number(ctx.match[1]));
    const p = await studentList(Number(ctx.match[2]));
    if (p) await edit(ctx, p.text, p.markup);
    return ctx.answerCbQuery("O'chirildi");
  }));

  bot.action(/^c:del:(\d+)$/, adminOnly(async (ctx) => {
    const id = Number(ctx.match[1]);
    const cls = await db.getClass(id);
    if (!cls) return ctx.answerCbQuery('Sinf topilmadi');
    await edit(
      ctx,
      `⚠️ <b>${esc(cls.name)}</b> sinfi va uning barcha o'quvchilari o'chiriladi. Davomat tarixi ham yo'qoladi. Davom etasizmi?`,
      Markup.inlineKeyboard([
        [Markup.button.callback("Ha, o'chirish", `c:yes:${id}`)],
        [Markup.button.callback('Bekor qilish', `m:${id}`)],
      ])
    );
    return ctx.answerCbQuery();
  }));

  bot.action(/^c:yes:(\d+)$/, adminOnly(async (ctx) => {
    await db.delClass(Number(ctx.match[1]));
    const p = await classesPanel();
    await edit(ctx, p.text, p.markup);
    return ctx.answerCbQuery("Sinf o'chirildi");
  }));

  bot.command('bekor', (ctx) => {
    waiting.delete(ctx.from.id);
    return ctx.reply('Bekor qilindi.', menu(ctx));
  });

  // ---------- Matn kiritish (sinf nomi / o'quvchilar) ----------
  bot.on('text', async (ctx) => {
    const st = waiting.get(ctx.from.id);
    if (!st || !isAdmin(ctx)) return ctx.reply('Menyudan tanlang 👇', menu(ctx));
    const text = ctx.message.text;

    if (st.type === 'class') {
      const name = text.trim().slice(0, 40);
      if (!name) return ctx.reply('Sinf nomini yozing yoki /bekor');
      try {
        const cls = await db.addClass(name);
        waiting.delete(ctx.from.id);
        const p = await classPanel(cls.id);
        return ctx.reply(`✅ «${esc(name)}» sinfi qo'shildi.\n\n${p.text}`, { parse_mode: 'HTML', ...p.markup });
      } catch (e) {
        if (e.code === '23505') return ctx.reply("Bu nomli sinf allaqachon bor. Boshqa nom yozing yoki /bekor");
        throw e;
      }
    }

    if (st.type === 'students') {
      const names = text.split('\n').map((s) => s.trim().slice(0, 80)).filter(Boolean).slice(0, 100);
      if (!names.length) return ctx.reply('Kamida bitta ism yozing yoki /bekor');
      await db.addStudents(st.classId, names);
      waiting.delete(ctx.from.id);
      const p = await classPanel(st.classId);
      return ctx.reply(`✅ ${names.length} ta o'quvchi qo'shildi.\n\n${p.text}`, { parse_mode: 'HTML', ...p.markup });
    }
  });

  // ---------- Xatolar va ishga tushirish ----------
  bot.catch(async (err, ctx) => {
    console.error('Bot xatosi:', err);
    try {
      if (ctx.callbackQuery) await ctx.answerCbQuery('Xatolik yuz berdi');
      else await ctx.reply('Xatolik yuz berdi, qayta urinib ko\'ring.');
    } catch (e) { /* e'tibor bermaymiz */ }
  });

  bot.telegram
    .setMyCommands([
      { command: 'davomat', description: 'Davomat belgilash' },
      { command: 'hisobot', description: 'Hisobot (masalan: /hisobot 2026-12-02)' },
      { command: 'sinflar', description: "Sinf va o'quvchilar (admin)" },
      { command: 'bekor', description: 'Joriy amalni bekor qilish' },
    ])
    .catch(() => {});

  bot.telegram.getMe().then((me) => console.log(`Bot ishga tushdi: @${me.username}`)).catch(() => {});
  bot.launch({ dropPendingUpdates: true }).catch((err) => {
    console.error('Bot ishga tushmadi:', err.message);
    process.exit(1);
  });

  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
  return bot;
}

module.exports = { startBot };
