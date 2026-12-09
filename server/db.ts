import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'hostel.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'student')),
      password_hash TEXT NOT NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_number TEXT NOT NULL UNIQUE,
      floor_number INTEGER NOT NULL,
      wing TEXT NOT NULL DEFAULT 'North Wing',
      room_type TEXT NOT NULL DEFAULT 'Double',
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      monthly_fee REAL NOT NULL CHECK (monthly_fee >= 0),
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Maintenance')),
      amenities TEXT NOT NULL DEFAULT 'Wi-Fi, Study Desk, Wardrobe',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'Male',
      course TEXT NOT NULL,
      year_of_study TEXT NOT NULL DEFAULT '1st Year',
      guardian_name TEXT NOT NULL,
      guardian_phone TEXT NOT NULL,
      guardian_relation TEXT NOT NULL DEFAULT 'Parent',
      address TEXT NOT NULL,
      admission_date TEXT NOT NULL,
      room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Checked Out')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS room_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      from_room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
      to_room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
      transfer_date TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      billing_month TEXT NOT NULL,
      amount_due REAL NOT NULL CHECK (amount_due >= 0),
      amount_paid REAL NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
      status TEXT NOT NULL CHECK (status IN ('Paid', 'Partial', 'Pending')),
      payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
      payment_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, billing_month)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'On Leave')),
      remarks TEXT NOT NULL DEFAULT '',
      marked_by TEXT NOT NULL DEFAULT 'Warden',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
      resolution_notes TEXT NOT NULL DEFAULT '',
      resolved_at TEXT,
      updated_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function getRecentMonths(count: number): string[] {
  const months: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    months.push(`${yyyy}-${mm}`);
  }
  return months;
}

function getRecentDays(count: number): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    days.push(`${yyyy}-${mm}-${dd}`);
  }
  return days;
}

export function seedSampleHostelData(): void {
  const existingRooms = db.prepare('SELECT COUNT(*) as cnt FROM rooms').get() as { cnt: number };
  if (existingRooms.cnt > 0) return;

  const insertRoom = db.prepare(`
    INSERT INTO rooms (room_number, floor_number, wing, room_type, capacity, monthly_fee, status, amenities)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleRooms = [
    ['101', 1, 'North Wing', 'Double', 2, 450, 'Active', 'Wi-Fi, Study Desk, Attached Bath, Wardrobe'],
    ['102', 1, 'North Wing', 'Double', 2, 450, 'Active', 'Wi-Fi, Study Desk, Attached Bath, Wardrobe'],
    ['103', 1, 'South Wing', 'Triple', 3, 360, 'Active', 'Wi-Fi, Study Desk, Shared Bath, Balcony'],
    ['201', 2, 'North Wing', 'Single', 1, 620, 'Active', 'Wi-Fi, AC, Study Desk, Attached Bath'],
    ['202', 2, 'North Wing', 'Double', 2, 480, 'Active', 'Wi-Fi, AC, Study Desk, Wardrobe'],
    ['203', 2, 'South Wing', 'Triple', 3, 380, 'Active', 'Wi-Fi, Study Desk, Wardrobe, Locker'],
    ['301', 3, 'North Wing', 'Double', 2, 500, 'Active', 'Wi-Fi, AC, Study Desk, Balcony'],
    ['302', 3, 'South Wing', '4-Bed', 4, 320, 'Active', 'Wi-Fi, Study Desk, Shared Bath, Lockers'],
    ['303', 3, 'South Wing', 'Double', 2, 450, 'Maintenance', 'Wi-Fi, Study Desk, Plumbing Upgrade'],
  ];

  for (const r of sampleRooms) {
    insertRoom.run(...r);
  }

  const roomRows = db.prepare('SELECT id, room_number, monthly_fee FROM rooms').all() as Array<{
    id: number;
    room_number: string;
    monthly_fee: number;
  }>;
  const roomMap = new Map(roomRows.map((r) => [r.room_number, r]));

  const insertStudent = db.prepare(`
    INSERT INTO students (
      student_code, full_name, email, phone, gender, course, year_of_study,
      guardian_name, guardian_phone, guardian_relation, address, admission_date, room_id, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const months = getRecentMonths(5);
  const currentMonth = months[months.length - 1];

  const sampleStudents = [
    ['HST-2026-001', 'Aarav Sharma', 'aarav.sharma@student.edu', '+1 (555) 234-8910', 'Male', 'Computer Science', '2nd Year', 'Rajesh Sharma', '+1 (555) 890-1122', 'Father', '42 Maple Avenue, Austin, TX', `${months[0]}-10`, roomMap.get('101')!.id, 'Active'],
    ['HST-2026-002', 'Liam O\'Connor', 'liam.oconnor@student.edu', '+1 (555) 234-8911', 'Male', 'Mechanical Eng.', '3rd Year', 'Claire O\'Connor', '+1 (555) 890-1123', 'Mother', '118 Oakridge Lane, Denver, CO', `${months[0]}-12`, roomMap.get('101')!.id, 'Active'],
    ['HST-2026-003', 'Priya Patel', 'priya.patel@student.edu', '+1 (555) 234-8912', 'Female', 'Data Science', '2nd Year', 'Neha Patel', '+1 (555) 890-1124', 'Mother', '75 Cedar Court, San Jose, CA', `${months[1]}-04`, roomMap.get('102')!.id, 'Active'],
    ['HST-2026-004', 'Sofia Martinez', 'sofia.martinez@student.edu', '+1 (555) 234-8913', 'Female', 'Architecture', '1st Year', 'Carlos Martinez', '+1 (555) 890-1125', 'Father', '210 Birch Street, Phoenix, AZ', `${months[1]}-08`, roomMap.get('102')!.id, 'Active'],
    ['HST-2026-005', 'Noah Kim', 'noah.kim@student.edu', '+1 (555) 234-8914', 'Male', 'Electrical Eng.', '4th Year', 'Min-Jae Kim', '+1 (555) 890-1126', 'Father', '904 Pine Terrace, Seattle, WA', `${months[2]}-02`, roomMap.get('201')!.id, 'Active'],
    ['HST-2026-006', 'Ethan Brooks', 'ethan.brooks@student.edu', '+1 (555) 234-8915', 'Male', 'Business Admin', '2nd Year', 'Sarah Brooks', '+1 (555) 890-1127', 'Mother', '311 Elmwood Drive, Chicago, IL', `${months[2]}-15`, roomMap.get('103')!.id, 'Active'],
    ['HST-2026-007', 'Maya Chen', 'maya.chen@student.edu', '+1 (555) 234-8916', 'Female', 'Computer Science', '3rd Year', 'David Chen', '+1 (555) 890-1128', 'Father', '64 Willow Way, Boston, MA', `${months[3]}-01`, roomMap.get('202')!.id, 'Active'],
    ['HST-2026-008', 'Lucas Bennett', 'lucas.bennett@student.edu', '+1 (555) 234-8917', 'Male', 'Civil Engineering', '1st Year', 'Mark Bennett', '+1 (555) 890-1129', 'Father', '519 Spruce Blvd, Portland, OR', `${months[3]}-11`, roomMap.get('203')!.id, 'Active'],
    ['HST-2026-009', 'Amara Okafor', 'amara.okafor@student.edu', '+1 (555) 234-8918', 'Female', 'Biotechnology', '2nd Year', 'Grace Okafor', '+1 (555) 890-1130', 'Mother', '88 Magnolia Road, Atlanta, GA', `${months[4]}-02`, roomMap.get('301')!.id, 'Active'],
    ['HST-2026-010', 'Daniel Rivera', 'daniel.rivera@student.edu', '+1 (555) 234-8919', 'Male', 'Data Science', '1st Year', 'Elena Rivera', '+1 (555) 890-1131', 'Mother', '152 Cypress Ave, Miami, FL', `${months[4]}-05`, roomMap.get('302')!.id, 'Active'],
  ];

  for (const s of sampleStudents) {
    insertStudent.run(...s);
  }

  const students = db.prepare(`
    SELECT s.id, s.student_code, r.monthly_fee
    FROM students s
    LEFT JOIN rooms r ON s.room_id = r.id
  `).all() as Array<{ id: number; student_code: string; monthly_fee: number | null }>;

  const insertFee = db.prepare(`
    INSERT INTO fees (receipt_number, student_id, billing_month, amount_due, amount_paid, status, payment_method, payment_date, notes, recorded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let receiptSeq = 1001;
  for (let mIdx = 0; mIdx < months.length; mIdx++) {
    const m = months[mIdx];
    for (let sIdx = 0; sIdx < students.length; sIdx++) {
      const st = students[sIdx];
      const feeDue = st.monthly_fee ?? 400;
      const receipt = `RCP-${m.replace('-', '')}-${receiptSeq++}`;

      if (mIdx < months.length - 1) {
        // Past months mostly paid, 1 partial
        if (mIdx === months.length - 2 && sIdx === 7) {
          insertFee.run(receipt, st.id, m, feeDue, Math.round(feeDue * 0.5), 'Partial', 'UPI / Instant', `${m}-10`, 'First installment received', 'Hostel Admin');
        } else {
          insertFee.run(receipt, st.id, m, feeDue, feeDue, 'Paid', sIdx % 2 === 0 ? 'Bank Transfer' : 'Card', `${m}-06`, 'Monthly hostel & utility fee', 'Hostel Admin');
        }
      } else {
        // Current month: mix of Paid, Partial, Pending
        if (sIdx < 6) {
          insertFee.run(receipt, st.id, currentMonth, feeDue, feeDue, 'Paid', sIdx % 2 === 0 ? 'Bank Transfer' : 'Online Portal', `${currentMonth}-04`, 'Settled on time', 'Hostel Admin');
        } else if (sIdx < 8) {
          insertFee.run(receipt, st.id, currentMonth, feeDue, Math.round(feeDue * 0.6), 'Partial', 'Cash', `${currentMonth}-06`, 'Balance promised by 15th', 'Warden Office');
        } else {
          insertFee.run(receipt, st.id, currentMonth, feeDue, 0, 'Pending', 'Unpaid', null, 'Monthly invoice generated', 'System');
        }
      }
    }
  }

  const days = getRecentDays(10);
  const insertAttendance = db.prepare(`
    INSERT INTO attendance (student_id, attendance_date, status, remarks, marked_by)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (let dIdx = 0; dIdx < days.length; dIdx++) {
    const day = days[dIdx];
    for (let sIdx = 0; sIdx < students.length; sIdx++) {
      const st = students[sIdx];
      let status: 'Present' | 'Absent' | 'On Leave' = 'Present';
      let remarks = '';
      if ((dIdx + sIdx) % 13 === 0) {
        status = 'Absent';
        remarks = 'Missed evening roll call';
      } else if ((dIdx + sIdx) % 17 === 0) {
        status = 'On Leave';
        remarks = 'Approved weekend home pass';
      }
      insertAttendance.run(st.id, day, status, remarks, 'Warden Office');
    }
  }

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (ticket_code, student_id, category, priority, subject, description, status, resolution_notes, resolved_at, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleComplaints = [
    ['CMP-2026-01', students[0].id, 'Internet / Wi-Fi', 'High', 'Weak Wi-Fi signal in Room 101', 'Packet loss occurs every evening after 8 PM on North Wing Floor 1.', 'In Progress', 'Network team scheduled router channel inspection.', null, 'Warden Office'],
    ['CMP-2026-02', students[2].id, 'Plumbing', 'Medium', 'Bathroom tap dripping continuously', 'Washbasin cold water valve in Room 102 does not shut off completely.', 'Pending', '', null, null],
    ['CMP-2026-03', students[4].id, 'Electrical', 'High', 'Desk lamp socket sparking', 'Power outlet near study table in Room 201 flickers when plugged in.', 'Resolved', 'Replaced 16A wall socket and tested grounding.', `${days[days.length - 2]} 14:30:00`, 'Maintenance Lead'],
    ['CMP-2026-04', students[5].id, 'Housekeeping', 'Low', 'Corridor dustbin replacement', 'South Wing Floor 1 corridor bin lid hinge is broken.', 'Resolved', 'Installed new covered bin.', `${days[days.length - 4]} 11:15:00`, 'Hostel Admin'],
    ['CMP-2026-05', students[7].id, 'Mess / Dining', 'Medium', 'Breakfast serving delay on Tuesdays', 'Hot beverages ran out at 8:15 AM during peak class rush.', 'In Progress', 'Increased Tuesday morning batch capacity with catering.', null, 'Hostel Admin'],
    ['CMP-2026-06', students[8].id, 'Security', 'Low', 'Duplicate room key request', 'Spare key needed for Room 301 locker cabinet.', 'Pending', '', null, null],
  ];

  for (const c of sampleComplaints) {
    insertComplaint.run(...c);
  }
}

export function seedUsersWithPasswords(params: {
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  staffPassword: string;
  studentPassword: string;
}): void {
  const tx = db.prepare.bind(db);
  const insertUser = tx(`
    INSERT INTO users (username, email, full_name, role, password_hash, student_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Ensure hostel sample data exists first
  seedSampleHostelData();

  insertUser.run(
    'admin',
    params.adminEmail.toLowerCase(),
    params.adminName,
    'admin',
    hashPassword(params.adminPassword),
    null
  );

  insertUser.run(
    'warden',
    'warden@hostel.edu',
    'Evelyn Mercer (Chief Warden)',
    'staff',
    hashPassword(params.staffPassword),
    null
  );

  const firstStudents = db.prepare('SELECT id, email, full_name, student_code FROM students ORDER BY id ASC LIMIT 5').all() as Array<{
    id: number;
    email: string;
    full_name: string;
    student_code: string;
  }>;

  for (const st of firstStudents) {
    insertUser.run(
      st.student_code.toLowerCase(),
      st.email.toLowerCase(),
      st.full_name,
      'student',
      hashPassword(params.studentPassword),
      st.id
    );
  }
}

export function ensureEnvAdminIfConfigured(): void {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (!envPass) return;

  seedSampleHostelData();

  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: number } | undefined;
  const hashed = hashPassword(envPass);
  if (existingAdmin) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashed, existingAdmin.id);
  } else {
    seedUsersWithPasswords({
      adminName: 'Hostel Administrator',
      adminEmail: 'admin@hostel.edu',
      adminPassword: envPass,
      staffPassword: envPass,
      studentPassword: envPass,
    });
  }
}
