# 📚 Maktab davomati boti (faqat Telegram)

Sayt yo'q, hammasi Telegram ichida.

**Administrator** (`ADMIN_IDS`): sinflar va o'quvchilarni qo'shadi/o'chiradi, davomat belgilaydi, hisobot ko'radi.
**O'qituvchi** (`TEACHER_IDS`): davomat belgilaydi va hisobot ko'radi.

## Botda ishlatish

| Tugma / buyruq | Nima qiladi |
|---|---|
| `📋 Davomat` (`/davomat`) | Sinfni tanlaysiz. Hamma avtomatik ✅ turadi, ism ustiga bosib ❌ kelmadi → 🕒 kechikdi qilasiz |
| `📊 Hisobot` (`/hisobot`) | Bugungi hisobot. Boshqa kun uchun: `/hisobot 2026-12-02` |
| `⚙️ Sinflar` (`/sinflar`) | Faqat admin: sinf qo'shish, o'quvchilarni yozib qo'shish, o'chirish |
| `/bekor` | Joriy amalni bekor qiladi |

## 1. GitHub'ga yuklash

```bash
git init
git add .
git commit -m "Davomat boti"
git branch -M main
git remote add origin https://github.com/FOYDALANUVCHI/maktab-bot.git
git push -u origin main
```

`.env` `.gitignore` da, shuning uchun token GitHub'ga ketmaydi.

## 2. Railway'da ishga tushirish

1. [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub repo** → repozitoriyni tanlang.
2. **+ New** → **Database** → **Add PostgreSQL**.
3. Bot servisi → **Variables**:

   | O'zgaruvchi | Qiymat |
   |---|---|
   | `BOT_TOKEN` | BotFather tokeni |
   | `ADMIN_IDS` | sizning Telegram ID ingiz |
   | `TEACHER_IDS` | o'qituvchilar ID lari (vergul bilan), bo'sh qoldirish mumkin |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `TZ_NAME` | `Asia/Tashkent` |

4. Domen kerak emas, bot o'zi Telegram'dan xabarlarni olib turadi.
5. **Deployments → Logs** da `Bot ishga tushdi: @...` yozuvi chiqsa, tayyor.

## Telegram ID ni qanday bilish

Botga `/start` yuboring, u ID ni ko'rsatadi. Birinchi marta `ADMIN_IDS` bo'sh bo'lsa ham `/start` ishlaydi.
ID ni olib `ADMIN_IDS` ga yozing, Railway qayta ishga tushadi.

## Muhim

- Bot bir vaqtda **faqat bitta joyda** ishlashi kerak (Railway **yoki** kompyuteringiz). Bir token bilan ikki joyda ishlasa xato chiqadi.
- Token chiqib ketsa: @BotFather → `/revoke`.
