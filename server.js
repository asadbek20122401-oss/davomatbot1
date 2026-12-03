const express = require('express');
const path = require('path');
const db = require('./db');
const auth = require('./auth');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const STATUSES = ['present', 'absent', 'late', 'excused'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(d) {
  if (!DATE_RE.test(d || '')) throw new HttpError(400, "Sana noto'g'ri");
  const dt = new Date(d + 'T00:00:00Z');
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== d) throw new HttpError(400, "Sana noto'g'ri");
  return d;
}
const toInt = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "Noto'g'ri identifikator");
  return n;
};
const intArray = (v) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
const publicUser = (u) => ({ id: u.id, login: u.login, full_name: u.full_name, role: u.role });

function handleError(e, res) {
  if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
  if (e && e.code === '23505') return res.status(409).json({ error: 'Bunday nom yoki login allaqachon mavjud' });
  console.error(e);
  return res.status(500).json({ error: 'Server xatosi' });
}
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => handleError(e, res));

// ---- Kirishga urinishlarni cheklash (xotirada) ----
const attempts = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (now - v.t > 15 * 60 * 1000) attempts.delete(k);
}, 5 * 60 * 1000).unref();
function isLimited(key) {
  const a = attempts.get(key);
  return !!a && Date.now() - a.t <= 15 * 60 * 1000 && a.n >= 10;
}
function noteFail(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.t > 15 * 60 * 1000) attempts.set(key, { n: 1, t: Date.now() });
  else a.n++;
}
function fmtTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('en-GB', {
    timeZone: process.env.TZ_NAME || 'Asia/Tashkent', hour: '2-digit', minute: '2-digit',
  });
}
const DUMMY_HASH ='00'.repeat(16) + ':' + '00'.repeat(64);

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use(express.static(path.join(__dirname, 'public')));

  // ---------- Kirish ----------
  app.post('/api/login', wrap(async (req, res) => {
    const login = String(req.body.login || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!login || !password) throw new HttpError(400, 'Login va parolni kiriting');
    const key = `${req.ip}|${login}`;
    if (isLimited(key)) throw new HttpError(429, "Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring");
    const u = await db.getUserByLogin(login);
    const ok = u ? await auth.verifyPassword(password, u.password_hash) : (await auth.verifyPassword(password, DUMMY_HASH), false);
    if (!ok) {
      noteFail(key);
      throw new HttpError(401, "Login yoki parol noto'g'ri");
    }
    attempts.delete(key);
    res.json({ token: auth.signToken(u.id), user: publicUser(u) });
  }));

  async function requireAuth(req, res, next) {
    try {
      const h = req.headers.authorization || '';
      const uid = auth.verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '');
      const u = uid ? await db.getUserById(uid) : null;
      if (!u) throw new HttpError(401, 'Kirish talab qilinadi');
      req.user = u;
      next();
    } catch (e) {
      handleError(e, res);
    }
  }
  const adminOnly = (req, res, next) =>
    req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Faqat administrator uchun' });

  const classScope = async (user) => (user.role === 'admin' ? null : db.teacherClassIds(user.id));
  async function assertClass(user, classId) {
    if (user.role === 'admin') return;
    const ids = await db.teacherClassIds(user.id);
    if (!ids.includes(classId)) throw new HttpError(403, 'Bu sinf sizga biriktirilmagan');
  }
  function assertEditableDate(user, date) {
    if (user.role !== 'admin' && date !== db.today()) {
      throw new HttpError(403, "Ustoz faqat bugungi davomatni o'zgartira oladi");
    }
  }

  app.use('/api', requireAuth);

  app.get('/api/me', wrap(async (req, res) => {
    res.json({ user: publicUser(req.user), today: db.today() });
  }));

  // ---------- Sinflar ----------
  app.get('/api/classes', wrap(async (req, res) => {
    res.json(await db.listClasses(await classScope(req.user)));
  }));
  app.post('/api/classes', adminOnly, wrap(async (req, res) => {
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) throw new HttpError(400, 'Sinf nomini kiriting');
    res.json(await db.addClass(name));
  }));
  app.delete('/api/classes/:id', adminOnly, wrap(async (req, res) => {
    await db.delClass(toInt(req.params.id));
    res.json({ ok: true });
  }));

  // ---------- O'quvchilar ----------
  app.get('/api/students', adminOnly, wrap(async (req, res) => {
    res.json(await db.listStudents(toInt(req.query.class_id)));
  }));
  app.post('/api/students', adminOnly, wrap(async (req, res) => {
    const classId = toInt(req.body.class_id);
    const names = String(req.body.names || '')
      .split('\n').map((s) => s.replace(/\s+/g, ' ').trim().slice(0, 120)).filter(Boolean).slice(0, 500);
    if (!names.length) throw new HttpError(400, 'Kamida bitta ism kiriting');
    if (!(await db.getClass(classId))) throw new HttpError(404, 'Sinf topilmadi');
    const added = await db.addStudents(classId, names);
    res.json({ ok: true, added, skipped: names.length - added });
  }));
  app.delete('/api/students/:id', adminOnly, wrap(async (req, res) => {
    await db.delStudent(toInt(req.params.id));
    res.json({ ok: true });
  }));

  // ---------- ERP fayldan import ----------
  app.post('/api/import', adminOnly, wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 20000) : [];
    const clean = [];
    for (const r of rows) {
      const cls = String((r && r.cls) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const name = String((r && r.name) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (cls && name) clean.push({ cls, name });
    }
    if (!clean.length) throw new HttpError(400, "Import uchun ma'lumot topilmadi");
    res.json(await db.importRows(clean));
  }));

  // ---------- Davomat ----------
  app.get('/api/attendance', wrap(async (req, res) => {
    const classId = toInt(req.query.class_id);
    const date = parseDate(req.query.date);
    await assertClass(req.user, classId);
    res.json(await db.getAttendance(classId, date));
  }));
  app.post('/api/attendance', wrap(async (req, res) => {
    const studentId = toInt(req.body.student_id);
    const date = parseDate(req.body.date);
    const status = req.body.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, "Status noto'g'ri");
    const classId = await db.studentClassId(studentId);
    if (!classId) throw new HttpError(404, "O'quvchi topilmadi");
    await assertClass(req.user, classId);
    assertEditableDate(req.user, date);
    await db.setStatus(studentId, date, status, req.user.id);
    res.json({ ok: true });
  }));
  app.post('/api/attendance/unmarked', wrap(async (req, res) => {
    const classId = toInt(req.body.class_id);
    const date = parseDate(req.body.date);
    const status = req.body.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, "Status noto'g'ri");
    await assertClass(req.user, classId);
    assertEditableDate(req.user, date);
    res.json({ ok: true, changed: await db.markUnmarked(classId, date, status, req.user.id) });
  }));

  // ---------- Hisobot ----------
  app.get('/api/report', wrap(async (req, res) => {
    const date = parseDate(req.query.date || db.today());
    res.json(await db.report(date, await classScope(req.user)));
  }));

  // ---------- Ustozlar (admin) ----------
  app.get('/api/teachers', adminOnly, wrap(async (req, res) => {
    res.json(await db.listTeachers());
  }));
  app.post('/api/teachers', adminOnly, wrap(async (req, res) => {
    const fullName = String(req.body.full_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const login = String(req.body.login || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!fullName) throw new HttpError(400, 'Ustoz ismini kiriting');
    if (!/^[a-z0-9._-]{3,32}$/.test(login)) throw new HttpError(400, 'Login 3-32 belgi: lotin harflari, raqam, nuqta, chiziq');
    if (password.length < 6) throw new HttpError(400, 'Parol kamida 6 belgidan iborat bo\'lsin');
    const u = await db.createUser({ login, passwordHash: await auth.hashPassword(password), fullName, role: 'teacher' });
    await db.setTeacherClasses(u.id, intArray(req.body.class_ids));
    res.json({ id: u.id });
  }));
  app.patch('/api/teachers/:id', adminOnly, wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const fullName = req.body.full_name != null ? String(req.body.full_name).replace(/\s+/g, ' ').trim().slice(0, 80) : null;
    let passwordHash = null;
    if (req.body.password) {
      if (String(req.body.password).length < 6) throw new HttpError(400, "Parol kamida 6 belgidan iborat bo'lsin");
      passwordHash = await auth.hashPassword(String(req.body.password));
    }
    if (fullName === '') throw new HttpError(400, 'Ustoz ismini kiriting');
    const changed = await db.updateTeacher(id, { fullName, passwordHash });
    if (!changed) throw new HttpError(404, 'Ustoz topilmadi');
    if (Array.isArray(req.body.class_ids)) await db.setTeacherClasses(id, intArray(req.body.class_ids));
    res.json({ ok: true });
  }));
  app.delete('/api/teachers/:id', adminOnly, wrap(async (req, res) => {
    const n = await db.deleteTeacher(toInt(req.params.id));
    if (!n) throw new HttpError(404, 'Ustoz topilmadi');
    res.json({ ok: true });
  }));

  // ---------- Nazorat (admin): kim davomatni topshirdi ----------
  app.get('/api/monitor', adminOnly, wrap(async (req, res) => {
    const date = parseDate(req.query.date || db.today());
    const { rows, unassigned } = await db.monitor(date);
    const byTeacher = new Map();
    for (const r of rows) {
      if (!byTeacher.has(r.user_id)) {
        byTeacher.set(r.user_id, { id: r.user_id, full_name: r.full_name, login: r.login, classes: [] });
      }
      if (r.class_id) {
        byTeacher.get(r.user_id).classes.push({
          id: r.class_id, name: r.class_name, total: r.total, marked: r.marked, last: fmtTime(r.last_marked),
        });
      }
    }
    const rank = { missing: 0, noclass: 1, empty: 2, done: 3 };
    const teachers = [...byTeacher.values()].map((t) => {
      t.classes.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
      const withStudents = t.classes.filter((c) => c.total > 0);
      let status = 'done';
      if (!t.classes.length) status = 'noclass';
      else if (!withStudents.length) status = 'empty';
      else if (withStudents.some((c) => c.marked < c.total)) status = 'missing';
      return { ...t, status };
    }).sort((a, b) => rank[a.status] - rank[b.status] || a.full_name.localeCompare(b.full_name));
    res.json({ date, teachers, unassigned });
  }));

  // ---------- Administrator akkaunti: login va parolni almashtirish ----------
  app.patch('/api/account', adminOnly, wrap(async (req, res) => {
    const key = `acct|${req.user.id}`;
    if (isLimited(key)) throw new HttpError(429, "Juda ko'p urinish. 15 daqiqadan keyin qayta urinib ko'ring");
    const current = String(req.body.current_password || '');
    if (!(await auth.verifyPassword(current, req.user.password_hash))) {
      noteFail(key);
      throw new HttpError(403, "Joriy parol noto'g'ri");
    }
    attempts.delete(key);
    const login = req.body.login != null ? String(req.body.login).trim().toLowerCase() : req.user.login;
    if (!/^[a-z0-9._-]{3,32}$/.test(login)) throw new HttpError(400, 'Login 3-32 belgi: lotin harflari, raqam, nuqta, chiziq');
    let passwordHash = null;
    if (req.body.password) {
      const pw = String(req.body.password);
      if (pw.length < 8) throw new HttpError(400, "Administrator paroli kamida 8 belgidan iborat bo'lsin");
      passwordHash = await auth.hashPassword(pw);
    }
    const updated = await db.updateAccount(req.user.id, { login, passwordHash });
    res.json({ user: publicUser(updated) });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Topilmadi' }));
  return app;
}

module.exports = { createApp };
