# 📚 Maktab davomati: Telegram Mini App + bot

**Administrator** ilovaga kirib: ERP'dan sinf va o'quvchilarni yuklaydi, ustozlarga login-parol beradi va ularni sinflarga biriktiradi.
**Ustoz** o'z login-paroli bilan kiradi va faqat o'z sinfining davomatini belgilaydi.

Statuslar: ✅ **Keldi** · ❌ **Kelmadi** · 🕒 **Kech keldi** · 📄 **Javob oldi**

## Qanday ishlaydi

- Botga `/start` yozilsa, **«📱 Ilovani ochish»** tugmasi chiqadi (bot menyusida ham «Ilova» tugmasi turadi).
- Ilova Telegram ichida ochiladi. Xuddi shu manzilni oddiy brauzerda ham ochish mumkin.
- **ERP'dan yuklash:** ERP'dan o'quvchilar ro'yxatini Excel (.xlsx) yoki CSV qilib yuklab oling. «Sinflar» bo'limiga tashlang. Tizim «Sinf» va «F.I.O.» ustunlarini o'zi topadi, siz tekshirib «Yuklash» bosasiz. Yangi sinflar o'zi yaratiladi, oldindan bor o'quvchilar takrorlanmaydi. Fayl har yangilanganda qayta yuklash mumkin.
- **Ustoz qo'shish:** «Ustozlar» → «Ustoz qo'shish» → ism, login, parol va qaysi sinflarning o'qituvchisi ekanini belgilang.
- Ustoz faqat **bugungi** davomatni o'zgartira oladi. Administrator istalgan sanani o'zgartira oladi.
- **Nazorat (faqat administrator):** har bir ustoz kartada ko'rinadi. Biriktirilgan sinflardagi hamma o'quvchi belgilanmaguncha ustoz **🔴 qizil** ("Topshirmadi" yoki "To'liq emas"), hammasi belgilangach **🟢 yashil**. Qizillar ro'yxat boshida turadi, menyuda esa qizil nishonda soni ko'rinadi. Sahifa har daqiqada o'zi yangilanadi. O'tgan kunlarni sana bo'yicha ham ko'rish mumkin.

## 1. Eski fayllarni yangilash (GitHub)

Repozitoriyga (`davomatbot1`) quyidagilarni yuklang: **eskilarini almashtiring**, yangilarini qo'shing.

```
auth.js  bot.js  db.js  index.js  server.js  package.json  README.md  .env.example  .gitignore
public/index.html
```

Brauzerda: **Add file → Upload files**, fayllarni tashlang (`public` papkasini ham, ichidagi `index.html` bilan), **Commit changes**.
Railway o'zi qayta quradi.

## 2. Railway sozlamalari

`davomatbot1` servisi → **Variables**:

| O'zgaruvchi | Qiymat |
|---|---|
| `BOT_TOKEN` | @BotFather tokeni (allaqachon bor) |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `ADMIN_PASSWORD` | **o'zingiz o'ylab topgan** administrator paroli (faqat birinchi marta kerak) |
| `ADMIN_LOGIN` | ixtiyoriy, bo'sh qoldirsangiz `admin` (keyin ilovadan o'zgartirasiz) |
| `TZ_NAME` | `Asia/Tashkent` |

Eski `ADMIN_IDS` va `TEACHER_IDS` endi kerak emas.

## 3. Domen berish (majburiy)

Mini App uchun ochiq manzil kerak:
`davomatbot1` → **Settings** → **Networking** → **Generate Domain**.

Domen paydo bo'lgach servis o'zi qayta ishga tushadi, bot menyusiga ilova tugmasi ulanadi.
Domen paydo bo'lmasa, `APP_URL` o'zgaruvchisiga `https://sizning-domen.up.railway.app` ni qo'lda yozing.

## 4. Birinchi kirish

1. Telegram'da botga `/start` → **«📱 Ilovani ochish»**.
2. Login: `admin`, parol: `ADMIN_PASSWORD` ga yozganingiz.
3. **Sinflar** → ERP faylini yuklang.
4. **Ustozlar** → ustoz qo'shing, sinfini belgilang. Login-parolni ustozga o'zingiz berasiz.

## Muhim

- Token va parollarni GitHub'ga yoki chatga yozmang, faqat Railway'da turadi.
- Bot bir vaqtda **faqat bitta joyda** ishlashi kerak.
- **Administrator login va parolini almashtirish:** ilovada chap pastdagi **Profil** tugmasi (telefonda tepadagi 👤 belgisi). Joriy parolni kiritib tasdiqlaysiz.
- `ADMIN_PASSWORD` faqat **birinchi marta** administrator yaratishda ishlatiladi. Keyin Railway'da uni o'zgartirsangiz, parol **o'zgarmaydi**. Ilovadagi Profil'dan o'zgartirganingiz saqlanib qoladi.
- **Admin parolini unutsangiz:** Railway'da `ADMIN_LOGIN`, `ADMIN_PASSWORD` va `ADMIN_RESET` = `true` yozing. Servis qayta ishga tushgach kirib, **`ADMIN_RESET` ni o'chirib tashlang**.
- Ustoz paroli: «Ustozlar → Tahrirlash» orqali.
- Ma'lumot bazasi eski versiyadan o'zi yangilanadi, mavjud sinf va o'quvchilar saqlanadi.
