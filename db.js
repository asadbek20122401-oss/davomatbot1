const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params);

function today() {
  const tz = process.env.TZ_NAME || 'Asia/Tashkent';
  return new Date().toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
}

async function init() {
  await q(`
    create table if not exists classes (
      id serial primary key,
      name text not null unique
    );
    create table if not exists students (
      id serial primary key,
      class_id int not null references classes(id) on delete cascade,
      full_name text not null
    );
    create table if not exists attendance (
      student_id int not null references students(id) on delete cascade,
      date date not null,
      status text not null check (status in ('present','absent','late')),
      primary key (student_id, date)
    );
  `);
}

// ---- Sinflar ----
async function listClasses() {
  const r = await q(`
    select c.id, c.name, count(s.id)::int as students
    from classes c left join students s on s.class_id = c.id
    group by c.id order by c.name`);
  return r.rows;
}
async function addClass(name) {
  const r = await q(`insert into classes(name) values($1) returning *`, [name]);
  return r.rows[0];
}
async function delClass(id) {
  await q(`delete from classes where id = $1`, [id]);
}
async function getClass(id) {
  const r = await q(`select * from classes where id = $1`, [id]);
  return r.rows[0];
}

// ---- O'quvchilar ----
async function listStudents(classId) {
  const r = await q(`select id, full_name from students where class_id = $1 order by full_name`, [classId]);
  return r.rows;
}
async function addStudents(classId, names) {
  for (const n of names) {
    await q(`insert into students(class_id, full_name) values($1,$2)`, [classId, n]);
  }
}
async function delStudent(id) {
  await q(`delete from students where id = $1`, [id]);
}

// ---- Davomat ----
async function getAttendance(classId, date) {
  const r = await q(`
    select s.id, s.full_name, a.status
    from students s
    left join attendance a on a.student_id = s.id and a.date = $2
    where s.class_id = $1
    order by s.full_name`, [classId, date]);
  return r.rows;
}
async function setStatus(studentId, date, status) {
  await q(`
    insert into attendance(student_id, date, status) values($1,$2,$3)
    on conflict (student_id, date) do update set status = excluded.status`,
    [studentId, date, status]);
}
async function markAll(classId, date, status) {
  await q(`
    insert into attendance(student_id, date, status)
    select id, $2, $3 from students where class_id = $1
    on conflict (student_id, date) do update set status = excluded.status`,
    [classId, date, status]);
}
// Hali belgilanmagan o'quvchilarni "present" qilib qo'yadi (bot ichida sinf ochilganda)
async function ensureDefault(classId, date) {
  await q(`
    insert into attendance(student_id, date, status)
    select id, $2, 'present' from students where class_id = $1
    on conflict do nothing`, [classId, date]);
}
// present -> absent -> late -> present
async function cycleStatus(studentId, date) {
  await q(`
    update attendance set status = case status
      when 'present' then 'absent'
      when 'absent' then 'late'
      else 'present' end
    where student_id = $1 and date = $2`, [studentId, date]);
}

// ---- Hisobot ----
async function report(date) {
  const r = await q(`
    select c.id as class_id, c.name as class_name,
      count(s.id)::int as total,
      count(*) filter (where a.status = 'present')::int as present,
      count(*) filter (where a.status = 'absent')::int as absent,
      count(*) filter (where a.status = 'late')::int as late,
      count(s.id) filter (where a.status is null)::int as unmarked,
      coalesce(array_agg(s.full_name order by s.full_name) filter (where a.status = 'absent'), '{}') as absent_names,
      coalesce(array_agg(s.full_name order by s.full_name) filter (where a.status = 'late'), '{}') as late_names
    from classes c
    left join students s on s.class_id = c.id
    left join attendance a on a.student_id = s.id and a.date = $1
    group by c.id order by c.name`, [date]);
  return r.rows;
}

module.exports = {
  today, init, listClasses, addClass, delClass, getClass,
  listStudents, addStudents, delStudent,
  getAttendance, setStatus, markAll, ensureDefault, cycleStatus, report,
};
