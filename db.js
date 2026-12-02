const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params);

// "5-A" dan oldin "10-A" kelmasligi uchun sinflarni raqam bo'yicha tartiblash
const CLASS_ORDER = `nullif(regexp_replace(c.name, '\\D.*$', ''), '')::int nulls last, c.name`;

function today() {
  const tz = process.env.TZ_NAME || 'Asia/Tashkent';
  return new Date().toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
}

async function init() {
  await q(`
    create table if not exists users (
      id serial primary key,
      login text not null unique,
      password_hash text not null,
      full_name text not null,
      role text not null check (role in ('admin','teacher')),
      created_at timestamptz not null default now()
    );
    create table if not exists classes (
      id serial primary key,
      name text not null unique
    );
    create table if not exists teacher_classes (
      user_id int not null references users(id) on delete cascade,
      class_id int not null references classes(id) on delete cascade,
      primary key (user_id, class_id)
    );
    create table if not exists students (
      id serial primary key,
      class_id int not null references classes(id) on delete cascade,
      full_name text not null
    );
    create table if not exists attendance (
      student_id int not null references students(id) on delete cascade,
      date date not null,
      status text not null,
      primary key (student_id, date)
    );
  `);
  // Eski versiyadan ko'chish uchun (ustunlar va status cheklovi)
  await q(`alter table attendance add column if not exists marked_by int references users(id) on delete set null`);
  await q(`alter table attendance add column if not exists updated_at timestamptz not null default now()`);
  await q(`alter table attendance drop constraint if exists attendance_status_check`);
  await q(`alter table attendance add constraint attendance_status_check check (status in ('present','absent','late','excused'))`);
  try {
    await q(`create unique index if not exists students_class_name_uq on students (class_id, lower(full_name))`);
  } catch (e) {
    console.warn("Diqqat: takroriy o'quvchilar bor, unikal indeks yaratilmadi:", e.message);
  }
}

// ---------- Foydalanuvchilar ----------
const USER_COLS = 'id, login, full_name, role';

async function getUserByLogin(login) {
  return (await q('select * from users where login = $1', [login])).rows[0];
}
async function getUserById(id) {
  return (await q('select * from users where id = $1', [id])).rows[0];
}
async function hasAdmin() {
  return (await q("select 1 from users where role = 'admin' limit 1")).rowCount > 0;
}
async function upsertAdmin(login, passwordHash, fullName) {
  await q(
    `insert into users(login, password_hash, full_name, role) values($1, $2, $3, 'admin')
     on conflict (login) do update set password_hash = excluded.password_hash, role = 'admin'`,
    [login, passwordHash, fullName]
  );
}
async function createUser({ login, passwordHash, fullName, role }) {
  const r = await q(
    `insert into users(login, password_hash, full_name, role) values($1, $2, $3, $4) returning ${USER_COLS}`,
    [login, passwordHash, fullName, role]
  );
  return r.rows[0];
}
async function updateTeacher(id, { fullName, passwordHash }) {
  const r = await q(
    `update users set full_name = coalesce($2, full_name), password_hash = coalesce($3, password_hash)
     where id = $1 and role = 'teacher'`,
    [id, fullName ?? null, passwordHash ?? null]
  );
  return r.rowCount;
}
async function deleteTeacher(id) {
  return (await q(`delete from users where id = $1 and role = 'teacher'`, [id])).rowCount;
}
async function listTeachers() {
  const r = await q(`
    select u.id, u.login, u.full_name,
      coalesce(array_agg(tc.class_id) filter (where tc.class_id is not null), '{}') as class_ids
    from users u
    left join teacher_classes tc on tc.user_id = u.id
    where u.role = 'teacher'
    group by u.id
    order by u.full_name`);
  return r.rows;
}
async function teacherClassIds(userId) {
  const r = await q('select class_id from teacher_classes where user_id = $1', [userId]);
  return r.rows.map((x) => x.class_id);
}
async function setTeacherClasses(userId, classIds) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('delete from teacher_classes where user_id = $1', [userId]);
    if (classIds.length) {
      await c.query(
        `insert into teacher_classes(user_id, class_id)
         select $1, c.id from classes c where c.id = any($2::int[])
         on conflict do nothing`,
        [userId, classIds]
      );
    }
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

// ---------- Sinflar ----------
// classIds = null bo'lsa hamma sinflar (admin), massiv bo'lsa faqat shular (ustoz)
async function listClasses(classIds = null) {
  const r = await q(
    `select c.id, c.name, count(s.id)::int as students
     from classes c left join students s on s.class_id = c.id
     where ($1::int[] is null or c.id = any($1::int[]))
     group by c.id order by ${CLASS_ORDER}`,
    [classIds]
  );
  return r.rows;
}
async function addClass(name) {
  return (await q('insert into classes(name) values($1) returning *', [name])).rows[0];
}
async function delClass(id) {
  await q('delete from classes where id = $1', [id]);
}
async function getClass(id) {
  return (await q('select * from classes where id = $1', [id])).rows[0];
}

// ---------- O'quvchilar ----------
async function listStudents(classId) {
  const r = await q('select id, full_name from students where class_id = $1 order by full_name', [classId]);
  return r.rows;
}
async function addStudents(classId, names) {
  const r = await q(
    `insert into students(class_id, full_name)
     select $1, n from unnest($2::text[]) n
     on conflict do nothing`,
    [classId, names]
  );
  return r.rowCount;
}
async function delStudent(id) {
  await q('delete from students where id = $1', [id]);
}
async function studentClassId(studentId) {
  const r = await q('select class_id from students where id = $1', [studentId]);
  return r.rows[0]?.class_id ?? null;
}

// ERP fayldan import: [{cls, name}] -> sinflar va o'quvchilar
async function importRows(rows) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const existing = await c.query('select id, name from classes');
    const map = new Map(existing.rows.map((r) => [r.name.toLowerCase(), r.id]));
    let newClasses = 0;
    const classIds = [];
    const names = [];
    for (const r of rows) {
      const key = r.cls.toLowerCase();
      let id = map.get(key);
      if (!id) {
        const ins = await c.query(
          `insert into classes(name) values($1)
           on conflict (name) do update set name = excluded.name returning id`,
          [r.cls]
        );
        id = ins.rows[0].id;
        map.set(key, id);
        newClasses++;
      }
      classIds.push(id);
      names.push(r.name);
    }
    const res = await c.query(
      `insert into students(class_id, full_name)
       select * from unnest($1::int[], $2::text[])
       on conflict do nothing`,
      [classIds, names]
    );
    await c.query('commit');
    return { newClasses, added: res.rowCount, skipped: rows.length - res.rowCount };
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

// ---------- Davomat ----------
async function getAttendance(classId, date) {
  const r = await q(
    `select s.id, s.full_name, a.status
     from students s
     left join attendance a on a.student_id = s.id and a.date = $2
     where s.class_id = $1
     order by s.full_name`,
    [classId, date]
  );
  return r.rows;
}
async function setStatus(studentId, date, status, userId) {
  await q(
    `insert into attendance(student_id, date, status, marked_by, updated_at) values($1, $2, $3, $4, now())
     on conflict (student_id, date) do update
       set status = excluded.status, marked_by = excluded.marked_by, updated_at = now()`,
    [studentId, date, status, userId]
  );
}
// Faqat hali belgilanmaganlarga status qo'yadi (kelmagan deb belgilanganlar o'zgarmaydi)
async function markUnmarked(classId, date, status, userId) {
  const r = await q(
    `insert into attendance(student_id, date, status, marked_by)
     select id, $2, $3, $4 from students where class_id = $1
     on conflict (student_id, date) do nothing`,
    [classId, date, status, userId]
  );
  return r.rowCount;
}

// ---------- Nazorat: ustozlar davomatni topshirdimi ----------
// Sinf "topshirilgan" = sinfda o'quvchi bor va hammasi belgilangan
async function supervision(date) {
  const r = await q(
    `select u.id as user_id, u.login, u.full_name,
       c.id as class_id, c.name as class_name,
       count(s.id)::int as total,
       count(a.student_id)::int as marked,
       max(a.updated_at) as last_at
     from users u
     left join teacher_classes tc on tc.user_id = u.id
     left join classes c on c.id = tc.class_id
     left join students s on s.class_id = c.id
     left join attendance a on a.student_id = s.id and a.date = $1
     where u.role = 'teacher'
     group by u.id, c.id
     order by u.full_name, ${CLASS_ORDER}`,
    [date]
  );
  const map = new Map();
  for (const row of r.rows) {
    let t = map.get(row.user_id);
    if (!t) {
      t = { id: row.user_id, login: row.login, full_name: row.full_name, classes: [], last_at: null };
      map.set(row.user_id, t);
    }
    if (row.class_id) {
      t.classes.push({ class_id: row.class_id, class_name: row.class_name, total: row.total, marked: row.marked });
      if (row.last_at && (!t.last_at || row.last_at > t.last_at)) t.last_at = row.last_at;
    }
  }
  return [...map.values()].map((t) => {
    const withStudents = t.classes.filter((c) => c.total > 0);
    let status = 'none'; // sinf yoki o'quvchi biriktirilmagan
    if (withStudents.length) status = withStudents.every((c) => c.marked === c.total) ? 'done' : 'pending';
    return { ...t, status };
  });
}

async function updateAdmin(id, { login, passwordHash }) {
  await q(
    `update users set login = coalesce($2, login), password_hash = coalesce($3, password_hash)
     where id = $1 and role = 'admin'`,
    [id, login ?? null, passwordHash ?? null]
  );
}

// ---------- Hisobot ----------
async function report(date, classIds = null) {
  const r = await q(
    `select c.id as class_id, c.name as class_name,
       count(s.id)::int as total,
       count(s.id) filter (where a.status = 'present')::int as present,
       count(s.id) filter (where a.status = 'absent')::int as absent,
       count(s.id) filter (where a.status = 'late')::int as late,
       count(s.id) filter (where a.status = 'excused')::int as excused,
       count(s.id) filter (where a.status is null)::int as unmarked,
       coalesce(array_agg(s.full_name order by s.full_name) filter (where a.status = 'absent'), '{}') as absent_names,
       coalesce(array_agg(s.full_name order by s.full_name) filter (where a.status = 'late'), '{}') as late_names,
       coalesce(array_agg(s.full_name order by s.full_name) filter (where a.status = 'excused'), '{}') as excused_names
     from classes c
     left join students s on s.class_id = c.id
     left join attendance a on a.student_id = s.id and a.date = $1
     where ($2::int[] is null or c.id = any($2::int[]))
     group by c.id
     order by ${CLASS_ORDER}`,
    [date, classIds]
  );
  return r.rows;
}

module.exports = {
  today, init,
  getUserByLogin, getUserById, hasAdmin, upsertAdmin, createUser, updateTeacher, deleteTeacher,
  listTeachers, teacherClassIds, setTeacherClasses,
  listClasses, addClass, delClass, getClass,
  listStudents, addStudents, delStudent, studentClassId, importRows,
  getAttendance, setStatus, markUnmarked, report, supervision, updateAdmin,
};
