import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  db,
  ensureEnvAdminIfConfigured,
  hashPassword,
  initDatabase,
  seedUsersWithPasswords,
  verifyPassword,
} from './server/db.ts';
import {
  buildReportData,
  generateExcelBuffer,
  generatePdfBuffer,
  generateReceiptPdfBuffer,
} from './server/reports.ts';
import type { AuthUser, ReportType, UserRole } from './src/types.ts';

initDatabase();
ensureEnvAdminIfConfigured();

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function signToken(user: AuthUser): string {
  const payload = {
    id: user.id,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyToken(token: string): { id: number; role: UserRole } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      id: number;
      role: UserRole;
      exp: number;
    };
    if (decoded.exp < Date.now()) return null;
    return { id: decoded.id, role: decoded.role };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const parsed = verifyToken(token);
  if (!parsed) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }
  const user = db.prepare(`
    SELECT id, username, email, full_name, role, student_id, is_active
    FROM users WHERE id = ?
  `).get(parsed.id) as (AuthUser & { is_active: number }) | undefined;

  if (!user || !user.is_active) {
    res.status(401).json({ error: 'User account is inactive or not found.' });
    return;
  }

  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    student_id: user.student_id,
  };
  next();
}

function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function generateNextStudentCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) AS max_id FROM students').get() as { max_id: number | null };
  const nextNum = (row.max_id ?? 0) + 1;
  return `HST-${year}-${String(nextNum).padStart(3, '0')}`;
}

function generateReceiptNumber(month: string): string {
  const rand = crypto.randomInt(1000, 9999);
  const compactMonth = month.replace('-', '');
  return `RCP-${compactMonth}-${rand}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Auth & First-Run Setup Routes ---
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    res.json({
      initialized: countRow.cnt > 0,
      envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const existing = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (existing.cnt > 0 || process.env.ADMIN_PASSCODE?.trim()) {
      res.status(409).json({ error: 'Portal has already been initialized.' });
      return;
    }

    const { adminName, adminEmail, adminPassword, staffPassword, studentPassword } = req.body as {
      adminName?: string;
      adminEmail?: string;
      adminPassword?: string;
      staffPassword?: string;
      studentPassword?: string;
    };

    if (!adminName?.trim() || !adminEmail?.trim() || !adminPassword || adminPassword.length < 6) {
      res.status(400).json({ error: 'Admin name, email, and a password of at least 6 characters are required.' });
      return;
    }

    const effectiveStaffPass = staffPassword && staffPassword.length >= 6 ? staffPassword : adminPassword;
    const effectiveStudentPass = studentPassword && studentPassword.length >= 6 ? studentPassword : adminPassword;

    try {
      db.exec('BEGIN IMMEDIATE');
      const recheck = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
      if (recheck.cnt > 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Portal has already been initialized.' });
        return;
      }

      seedUsersWithPasswords({
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim(),
        adminPassword,
        staffPassword: effectiveStaffPass,
        studentPassword: effectiveStudentPass,
      });
      db.exec('COMMIT');

      const adminUser = db.prepare(`
        SELECT id, username, email, full_name, role, student_id
        FROM users WHERE role = 'admin' LIMIT 1
      `).get() as unknown as AuthUser;

      res.status(201).json({
        token: signToken(adminUser),
        user: adminUser,
      });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to initialize portal.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, expectedRole } = req.body as {
      identifier?: string;
      password?: string;
      expectedRole?: UserRole;
    };

    if (!identifier?.trim() || !password) {
      res.status(400).json({ error: 'Email/username and password are required.' });
      return;
    }

    const cleanId = identifier.trim().toLowerCase();
    const userRow = db.prepare(`
      SELECT id, username, email, full_name, role, password_hash, student_id, is_active
      FROM users
      WHERE lower(email) = ? OR lower(username) = ?
      LIMIT 1
    `).get(cleanId, cleanId) as (AuthUser & { password_hash: string; is_active: number }) | undefined;

    if (!userRow || !userRow.is_active || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check your email/ID and password.' });
      return;
    }

    if (expectedRole && userRow.role !== expectedRole) {
      res.status(403).json({ error: `This account is registered under the "${userRow.role}" role. Please switch the role tab.` });
      return;
    }

    const user: AuthUser = {
      id: userRow.id,
      username: userRow.username,
      email: userRow.email,
      full_name: userRow.full_name,
      role: userRow.role,
      student_id: userRow.student_id,
    };

    res.json({
      token: signToken(user),
      user,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  // --- Admin User Management ---
  app.get('/api/users', requireAuth, requireRole('admin'), (_req, res) => {
    const users = db.prepare(`
      SELECT u.id, u.username, u.email, u.full_name, u.role, u.student_id, u.is_active, u.created_at,
             s.student_code
      FROM users u
      LEFT JOIN students s ON u.student_id = s.id
      ORDER BY u.role ASC, u.id ASC
    `).all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
    const { username, email, full_name, role, password, student_id } = req.body as {
      username?: string;
      email?: string;
      full_name?: string;
      role?: UserRole;
      password?: string;
      student_id?: number | null;
    };

    if (!username?.trim() || !email?.trim() || !full_name?.trim() || !role || !password || password.length < 6) {
      res.status(400).json({ error: 'All fields and a password of at least 6 characters are required.' });
      return;
    }
    if (!['admin', 'staff', 'student'].includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }

    try {
      const result = db.prepare(`
        INSERT INTO users (username, email, full_name, role, password_hash, student_id)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        username.trim().toLowerCase(),
        email.trim().toLowerCase(),
        full_name.trim(),
        role,
        hashPassword(password),
        role === 'student' ? (student_id ?? null) : null
      );
      res.status(201).json({ id: Number(result.lastInsertRowid) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Username or email already exists.' });
    }
  });

  // --- Dashboard Metrics (Admin & Staff) ---
  app.get('/api/dashboard', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const today = new Date().toISOString().slice(0, 10);

    const totalStudents = (db.prepare("SELECT COUNT(*) as cnt FROM students WHERE status = 'Active'").get() as { cnt: number }).cnt;
    const roomStats = db.prepare(`
      SELECT
        COUNT(*) AS total_rooms,
        SUM(CASE WHEN status = 'Active' THEN capacity ELSE 0 END) AS total_beds
      FROM rooms
    `).get() as { total_rooms: number; total_beds: number };

    const roomsList = db.prepare(`
      SELECT r.id, r.capacity, r.status, COUNT(s.id) AS occupied
      FROM rooms r
      LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
      GROUP BY r.id
    `).all() as Array<{ id: number; capacity: number; status: string; occupied: number }>;

    const occupiedRooms = roomsList.filter((r) => r.occupied > 0).length;
    const availableRooms = roomsList.filter((r) => r.status === 'Active' && r.occupied < r.capacity).length;
    const occupiedBeds = roomsList.reduce((sum, r) => sum + r.occupied, 0);
    const totalBeds = roomStats.total_beds || 0;
    const availableBeds = Math.max(0, totalBeds - occupiedBeds);

    const monthFeeRow = db.prepare(`
      SELECT
        COALESCE(SUM(amount_paid), 0) AS collected,
        COALESCE(SUM(amount_due), 0) AS expected
      FROM fees WHERE billing_month = ?
    `).get(currentMonth) as { collected: number; expected: number };

    const pendingFeeRow = db.prepare(`
      SELECT COALESCE(SUM(amount_due - amount_paid), 0) AS pending
      FROM fees WHERE status IN ('Pending', 'Partial')
    `).get() as { pending: number };

    const pendingComplaints = (db.prepare("SELECT COUNT(*) as cnt FROM complaints WHERE status IN ('Pending', 'In Progress')").get() as { cnt: number }).cnt;

    const todayAttendance = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_cnt,
        COUNT(*) AS marked_cnt
      FROM attendance WHERE attendance_date = ?
    `).get(today) as { present_cnt: number | null; marked_cnt: number };

    const monthlyFeeChart = db.prepare(`
      SELECT
        billing_month AS month,
        COALESCE(SUM(amount_paid), 0) AS collected,
        COALESCE(SUM(amount_due - amount_paid), 0) AS pending
      FROM fees
      GROUP BY billing_month
      ORDER BY billing_month DESC
      LIMIT 6
    `).all().reverse() as Array<{ month: string; collected: number; pending: number }>;

    const roomOccupancyByFloor = db.prepare(`
      SELECT
        ('Floor ' || floor_number) AS floor,
        SUM(occupied) AS occupied,
        SUM(MAX(0, active_cap - occupied)) AS available
      FROM (
        SELECT
          r.id,
          r.floor_number,
          CASE WHEN r.status = 'Active' THEN r.capacity ELSE 0 END AS active_cap,
          COUNT(s.id) AS occupied
        FROM rooms r
        LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
        GROUP BY r.id
      )
      GROUP BY floor_number
      ORDER BY floor_number ASC
    `).all() as Array<{ floor: string; occupied: number; available: number }>;

    const studentByCourse = db.prepare(`
      SELECT course, COUNT(*) AS count
      FROM students
      WHERE status = 'Active'
      GROUP BY course
      ORDER BY count DESC
      LIMIT 6
    `).all() as Array<{ course: string; count: number }>;

    const recentRegistrations = db.prepare(`
      SELECT s.*, r.room_number, r.floor_number, r.monthly_fee AS room_monthly_fee
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      ORDER BY s.admission_date DESC, s.id DESC
      LIMIT 5
    `).all();

    const recentPayments = db.prepare(`
      SELECT
        f.*,
        (f.amount_due - f.amount_paid) AS balance,
        s.student_code,
        s.full_name AS student_name,
        r.room_number
      FROM fees f
      JOIN students s ON f.student_id = s.id
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE f.amount_paid > 0
      ORDER BY f.payment_date DESC, f.id DESC
      LIMIT 5
    `).all();

    res.json({
      kpis: {
        totalStudents,
        totalRooms: roomStats.total_rooms || 0,
        availableRooms,
        occupiedRooms,
        totalBeds,
        occupiedBeds,
        availableBeds,
        monthlyCollectedFees: monthFeeRow.collected,
        monthlyExpectedFees: monthFeeRow.expected,
        pendingFees: pendingFeeRow.pending,
        pendingComplaints,
        todayPresentCount: todayAttendance.present_cnt ?? 0,
        todayMarkedCount: todayAttendance.marked_cnt ?? 0,
      },
      monthlyFeeChart,
      roomOccupancyByFloor,
      studentByCourse,
      recentRegistrations,
      recentPayments,
    });
  });

  // --- Student Self-Service Portal Overview ---
  app.get('/api/student-portal/overview', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    if (!req.user?.student_id) {
      res.status(404).json({ error: 'No student profile is linked to this login.' });
      return;
    }

    const student = db.prepare(`
      SELECT s.*, r.room_number, r.floor_number, r.wing, r.room_type, r.monthly_fee AS room_monthly_fee, r.amenities
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE s.id = ?
    `).get(req.user.student_id);

    const fees = db.prepare(`
      SELECT f.*, (f.amount_due - f.amount_paid) AS balance, s.student_code, s.full_name AS student_name, r.room_number
      FROM fees f
      JOIN students s ON f.student_id = s.id
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE f.student_id = ?
      ORDER BY f.billing_month DESC
    `).all(req.user.student_id);

    const attendance = db.prepare(`
      SELECT * FROM attendance
      WHERE student_id = ?
      ORDER BY attendance_date DESC
      LIMIT 30
    `).all(req.user.student_id);

    const complaints = db.prepare(`
      SELECT c.*, s.student_code, s.full_name AS student_name, r.room_number
      FROM complaints c
      JOIN students s ON c.student_id = s.id
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE c.student_id = ?
      ORDER BY c.created_at DESC
    `).all(req.user.student_id);

    res.json({ student, fees, attendance, complaints });
  });

  // --- Students CRUD ---
  app.get('/api/students', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const roomFilter = typeof req.query.room === 'string' ? req.query.room : 'all';

    let sql = `
      SELECT s.*, r.room_number, r.floor_number, r.monthly_fee AS room_monthly_fee
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];

    if (search) {
      sql += ` AND (lower(s.full_name) LIKE ? OR lower(s.student_code) LIKE ? OR lower(s.email) LIKE ? OR lower(s.phone) LIKE ? OR lower(s.course) LIKE ?)`;
      const pat = `%${search}%`;
      params.push(pat, pat, pat, pat, pat);
    }
    if (status !== 'all') {
      sql += ' AND s.status = ?';
      params.push(status);
    }
    if (roomFilter === 'assigned') {
      sql += ' AND s.room_id IS NOT NULL';
    } else if (roomFilter === 'unassigned') {
      sql += ' AND s.room_id IS NULL';
    }

    sql += ' ORDER BY s.id DESC';
    const students = db.prepare(sql).all(...params);
    res.json({ students });
  });

  app.get('/api/students/:id', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const id = Number(req.params.id);
    const student = db.prepare(`
      SELECT s.*, r.room_number, r.floor_number, r.monthly_fee AS room_monthly_fee
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE s.id = ?
    `).get(id);

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const fees = db.prepare(`
      SELECT f.*, (f.amount_due - f.amount_paid) AS balance
      FROM fees f WHERE f.student_id = ? ORDER BY f.billing_month DESC
    `).all(id);

    const attendanceSummary = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent_days,
        SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS leave_days,
        COUNT(*) AS total_days
      FROM attendance WHERE student_id = ?
    `).get(id);

    const complaints = db.prepare('SELECT * FROM complaints WHERE student_id = ? ORDER BY created_at DESC').all(id);

    res.json({ student, fees, attendanceSummary, complaints });
  });

  app.post('/api/students', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const {
      full_name, email, phone, gender, course, year_of_study,
      guardian_name, guardian_phone, guardian_relation, address,
      admission_date, room_id, portal_password
    } = req.body as Record<string, string | number | null | undefined>;

    if (!String(full_name || '').trim() || !String(email || '').trim() || !String(phone || '').trim() || !String(course || '').trim() || !String(guardian_name || '').trim() || !String(guardian_phone || '').trim() || !String(address || '').trim()) {
      res.status(400).json({ error: 'Please complete all required student and guardian fields.' });
      return;
    }

    const parsedRoomId = room_id ? Number(room_id) : null;
    const studentCode = generateNextStudentCode();
    const admDate = String(admission_date || new Date().toISOString().slice(0, 10));

    try {
      db.exec('BEGIN IMMEDIATE');
      if (parsedRoomId) {
        const room = db.prepare(`
          SELECT r.id, r.capacity, r.status, COUNT(s.id) AS occupied
          FROM rooms r
          LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
          WHERE r.id = ?
          GROUP BY r.id
        `).get(parsedRoomId) as { id: number; capacity: number; status: string; occupied: number } | undefined;

        if (!room || room.status !== 'Active') {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Selected room is unavailable or under maintenance.' });
          return;
        }
        if (room.occupied >= room.capacity) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Selected room is already at full capacity.' });
          return;
        }
      }

      const result = db.prepare(`
        INSERT INTO students (
          student_code, full_name, email, phone, gender, course, year_of_study,
          guardian_name, guardian_phone, guardian_relation, address, admission_date, room_id, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
      `).run(
        studentCode,
        String(full_name).trim(),
        String(email).trim().toLowerCase(),
        String(phone).trim(),
        String(gender || 'Male'),
        String(course).trim(),
        String(year_of_study || '1st Year'),
        String(guardian_name).trim(),
        String(guardian_phone).trim(),
        String(guardian_relation || 'Parent'),
        String(address).trim(),
        admDate,
        parsedRoomId
      );

      const newStudentId = Number(result.lastInsertRowid);

      // Optionally create portal login if password was supplied
      if (typeof portal_password === 'string' && portal_password.length >= 6) {
        db.prepare(`
          INSERT INTO users (username, email, full_name, role, password_hash, student_id)
          VALUES (?, ?, ?, 'student', ?, ?)
        `).run(
          studentCode.toLowerCase(),
          String(email).trim().toLowerCase(),
          String(full_name).trim(),
          hashPassword(portal_password),
          newStudentId
        );
      }

      db.exec('COMMIT');
      res.status(201).json({ id: newStudentId, student_code: studentCode });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to register student (email may already exist).' });
    }
  });

  app.put('/api/students/:id', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const {
      full_name, email, phone, gender, course, year_of_study,
      guardian_name, guardian_phone, guardian_relation, address,
      admission_date, status
    } = req.body as Record<string, string | undefined>;

    if (!full_name?.trim() || !email?.trim() || !phone?.trim() || !course?.trim()) {
      res.status(400).json({ error: 'Name, email, phone, and course are required.' });
      return;
    }

    const nextStatus = status === 'Checked Out' ? 'Checked Out' : 'Active';
    const nextRoomId = nextStatus === 'Checked Out' ? null : existing.room_id;

    try {
      db.prepare(`
        UPDATE students SET
          full_name = ?, email = ?, phone = ?, gender = ?, course = ?, year_of_study = ?,
          guardian_name = ?, guardian_phone = ?, guardian_relation = ?, address = ?,
          admission_date = ?, status = ?, room_id = ?
        WHERE id = ?
      `).run(
        full_name.trim(),
        email.trim().toLowerCase(),
        phone.trim(),
        gender || String(existing.gender),
        course.trim(),
        year_of_study || String(existing.year_of_study),
        (guardian_name || String(existing.guardian_name)).trim(),
        (guardian_phone || String(existing.guardian_phone)).trim(),
        guardian_relation || String(existing.guardian_relation),
        (address || String(existing.address)).trim(),
        admission_date || String(existing.admission_date),
        nextStatus,
        nextRoomId as number | null,
        id
      );

      res.json({ updated: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update student.' });
    }
  });

  app.delete('/api/students/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare('DELETE FROM students WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // --- Rooms CRUD & Allocation/Transfer ---
  app.get('/api/rooms', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
    const rooms = db.prepare(`
      SELECT
        r.*,
        COUNT(s.id) AS occupied_beds,
        MAX(0, r.capacity - COUNT(s.id)) AS available_beds,
        CASE
          WHEN r.status = 'Maintenance' THEN 'Maintenance'
          WHEN COUNT(s.id) >= r.capacity THEN 'Full'
          WHEN COUNT(s.id) > 0 THEN 'Partially Occupied'
          ELSE 'Available'
        END AS availability_status
      FROM rooms r
      LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
      GROUP BY r.id
      ORDER BY r.floor_number ASC, r.room_number ASC
    `).all() as Array<Record<string, unknown>>;

    const occupantsRows = db.prepare(`
      SELECT id, student_code, full_name, course, phone, room_id
      FROM students
      WHERE status = 'Active' AND room_id IS NOT NULL
    `).all() as Array<{ id: number; student_code: string; full_name: string; course: string; phone: string; room_id: number }>;

    const byRoom = new Map<number, typeof occupantsRows>();
    for (const occ of occupantsRows) {
      const list = byRoom.get(occ.room_id) ?? [];
      list.push(occ);
      byRoom.set(occ.room_id, list);
    }

    const enriched = rooms.map((r) => ({
      ...r,
      occupants: byRoom.get(Number(r.id)) ?? [],
    }));

    res.json({ rooms: enriched });
  });

  app.post('/api/rooms', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const { room_number, floor_number, wing, room_type, capacity, monthly_fee, status, amenities } = req.body as {
      room_number?: string;
      floor_number?: number;
      wing?: string;
      room_type?: string;
      capacity?: number;
      monthly_fee?: number;
      status?: 'Active' | 'Maintenance';
      amenities?: string;
    };

    if (!room_number?.trim() || floor_number === undefined || !capacity || capacity < 1 || monthly_fee === undefined || monthly_fee < 0) {
      res.status(400).json({ error: 'Room number, floor, valid capacity, and monthly fee are required.' });
      return;
    }

    try {
      const result = db.prepare(`
        INSERT INTO rooms (room_number, floor_number, wing, room_type, capacity, monthly_fee, status, amenities)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        room_number.trim(),
        Number(floor_number),
        (wing || 'North Wing').trim(),
        (room_type || 'Double').trim(),
        Number(capacity),
        Number(monthly_fee),
        status === 'Maintenance' ? 'Maintenance' : 'Active',
        (amenities || 'Wi-Fi, Study Desk, Wardrobe').trim()
      );
      res.status(201).json({ id: Number(result.lastInsertRowid) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Room number already exists.' });
    }
  });

  app.put('/api/rooms/:id', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const id = Number(req.params.id);
    const { room_number, floor_number, wing, room_type, capacity, monthly_fee, status, amenities } = req.body as {
      room_number?: string;
      floor_number?: number;
      wing?: string;
      room_type?: string;
      capacity?: number;
      monthly_fee?: number;
      status?: 'Active' | 'Maintenance';
      amenities?: string;
    };

    const occCount = (db.prepare("SELECT COUNT(*) as cnt FROM students WHERE room_id = ? AND status = 'Active'").get(id) as { cnt: number }).cnt;
    if (capacity !== undefined && Number(capacity) < occCount) {
      res.status(400).json({ error: `Cannot reduce capacity below current active occupants (${occCount}).` });
      return;
    }
    if (status === 'Maintenance' && occCount > 0) {
      res.status(400).json({ error: 'Transfer active students out before placing this room under maintenance.' });
      return;
    }

    try {
      db.prepare(`
        UPDATE rooms SET room_number = ?, floor_number = ?, wing = ?, room_type = ?, capacity = ?, monthly_fee = ?, status = ?, amenities = ?
        WHERE id = ?
      `).run(
        String(room_number).trim(),
        Number(floor_number),
        String(wing || 'North Wing').trim(),
        String(room_type || 'Double').trim(),
        Number(capacity),
        Number(monthly_fee),
        status === 'Maintenance' ? 'Maintenance' : 'Active',
        String(amenities || '').trim(),
        id
      );
      res.json({ updated: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update room.' });
    }
  });

  app.delete('/api/rooms/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = Number(req.params.id);
    const occCount = (db.prepare("SELECT COUNT(*) as cnt FROM students WHERE room_id = ? AND status = 'Active'").get(id) as { cnt: number }).cnt;
    if (occCount > 0) {
      res.status(400).json({ error: 'Cannot delete a room with active students. Transfer students first.' });
      return;
    }
    const info = db.prepare('DELETE FROM rooms WHERE id = ?').run(id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/rooms/allocate', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const { student_id, to_room_id, reason } = req.body as {
      student_id?: number;
      to_room_id?: number;
      reason?: string;
    };

    if (!student_id || !to_room_id) {
      res.status(400).json({ error: 'Student and destination room are required.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const student = db.prepare("SELECT id, room_id, status FROM students WHERE id = ? AND status = 'Active'").get(Number(student_id)) as {
        id: number;
        room_id: number | null;
        status: string;
      } | undefined;

      if (!student) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Active student not found.' });
        return;
      }

      if (student.room_id === Number(to_room_id)) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Student is already assigned to this room.' });
        return;
      }

      const room = db.prepare(`
        SELECT r.id, r.capacity, r.status, COUNT(s.id) AS occupied
        FROM rooms r
        LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
        WHERE r.id = ?
        GROUP BY r.id
      `).get(Number(to_room_id)) as { id: number; capacity: number; status: string; occupied: number } | undefined;

      if (!room || room.status !== 'Active') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Target room is not active.' });
        return;
      }
      if (room.occupied >= room.capacity) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Target room has no available beds.' });
        return;
      }

      db.prepare('UPDATE students SET room_id = ? WHERE id = ?').run(Number(to_room_id), student.id);
      db.prepare(`
        INSERT INTO room_transfers (student_id, from_room_id, to_room_id, transfer_date, reason, performed_by)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        student.id,
        student.room_id,
        Number(to_room_id),
        new Date().toISOString().slice(0, 10),
        (reason || (student.room_id ? 'Room Transfer' : 'Initial Room Allocation')).trim(),
        req.user?.full_name || 'Admin'
      );

      db.exec('COMMIT');
      res.json({ success: true });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Room allocation failed.' });
    }
  });

  app.get('/api/rooms/transfers', requireAuth, requireRole('admin', 'staff'), (_req, res) => {
    const transfers = db.prepare(`
      SELECT
        t.*,
        s.student_code,
        s.full_name AS student_name,
        rf.room_number AS from_room,
        rt.room_number AS to_room
      FROM room_transfers t
      JOIN students s ON t.student_id = s.id
      LEFT JOIN rooms rf ON t.from_room_id = rf.id
      LEFT JOIN rooms rt ON t.to_room_id = rt.id
      ORDER BY t.id DESC
      LIMIT 25
    `).all();
    res.json({ transfers });
  });

  // --- Fee Management ---
  app.get('/api/fees', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month : 'all';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let sql = `
      SELECT
        f.*,
        (f.amount_due - f.amount_paid) AS balance,
        s.student_code,
        s.full_name AS student_name,
        r.room_number
      FROM fees f
      JOIN students s ON f.student_id = s.id
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE 1=1
    `;
    const params: Array<string> = [];

    if (month !== 'all') {
      sql += ' AND f.billing_month = ?';
      params.push(month);
    }
    if (status !== 'all') {
      sql += ' AND f.status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (lower(s.full_name) LIKE ? OR lower(s.student_code) LIKE ? OR lower(f.receipt_number) LIKE ?)';
      const pat = `%${search}%`;
      params.push(pat, pat, pat);
    }

    sql += ' ORDER BY f.billing_month DESC, f.id DESC';
    const fees = db.prepare(sql).all(...params);
    res.json({ fees });
  });

  app.post('/api/fees/generate-monthly', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const { billing_month } = req.body as { billing_month?: string };
    if (!billing_month || !/^\d{4}-\d{2}$/.test(billing_month)) {
      res.status(400).json({ error: 'Valid billing month (YYYY-MM) is required.' });
      return;
    }

    const activeStudents = db.prepare(`
      SELECT s.id, COALESCE(r.monthly_fee, 400) AS due_amount
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE s.status = 'Active'
    `).all() as Array<{ id: number; due_amount: number }>;

    let createdCount = 0;
    const insertStmt = db.prepare(`
      INSERT OR IGNORE INTO fees (receipt_number, student_id, billing_month, amount_due, amount_paid, status, payment_method, payment_date, notes, recorded_by)
      VALUES (?, ?, ?, ?, 0, 'Pending', 'Unpaid', NULL, 'Monthly hostel fee invoice', ?)
    `);

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const st of activeStudents) {
        const resInsert = insertStmt.run(
          generateReceiptNumber(billing_month),
          st.id,
          billing_month,
          st.due_amount,
          req.user?.full_name || 'Admin'
        );
        if (resInsert.changes > 0) createdCount++;
      }
      db.exec('COMMIT');
      res.json({ createdCount });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate invoices.' });
    }
  });

  app.post('/api/fees', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const { student_id, billing_month, amount_due, amount_paid, payment_method, payment_date, notes } = req.body as {
      student_id?: number;
      billing_month?: string;
      amount_due?: number;
      amount_paid?: number;
      payment_method?: string;
      payment_date?: string;
      notes?: string;
    };

    if (!student_id || !billing_month || amount_due === undefined || amount_due < 0) {
      res.status(400).json({ error: 'Student, billing month, and valid amount due are required.' });
      return;
    }

    const paid = Math.max(0, Number(amount_paid ?? 0));
    const due = Number(amount_due);
    const status = paid >= due ? 'Paid' : paid > 0 ? 'Partial' : 'Pending';
    const effectivePaidDate = paid > 0 ? (payment_date || new Date().toISOString().slice(0, 10)) : null;

    try {
      const receipt = generateReceiptNumber(billing_month);
      const result = db.prepare(`
        INSERT INTO fees (receipt_number, student_id, billing_month, amount_due, amount_paid, status, payment_method, payment_date, notes, recorded_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        receipt,
        Number(student_id),
        billing_month,
        due,
        paid,
        status,
        paid > 0 ? (payment_method || 'Bank Transfer') : 'Unpaid',
        effectivePaidDate,
        (notes || '').trim(),
        req.user?.full_name || 'Admin'
      );
      res.status(201).json({ id: Number(result.lastInsertRowid), receipt_number: receipt });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Fee record already exists for this student and month.' });
    }
  });

  app.post('/api/fees/:id/pay', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { payment_amount, payment_method, payment_date, notes } = req.body as {
      payment_amount?: number;
      payment_method?: string;
      payment_date?: string;
      notes?: string;
    };

    const fee = db.prepare('SELECT * FROM fees WHERE id = ?').get(id) as {
      id: number;
      amount_due: number;
      amount_paid: number;
    } | undefined;

    if (!fee) {
      res.status(404).json({ error: 'Fee invoice not found.' });
      return;
    }

    const addAmount = Number(payment_amount ?? 0);
    if (isNaN(addAmount) || addAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than 0.' });
      return;
    }

    const newPaid = Math.min(fee.amount_due, fee.amount_paid + addAmount);
    const newStatus = newPaid >= fee.amount_due ? 'Paid' : 'Partial';

    db.prepare(`
      UPDATE fees SET
        amount_paid = ?,
        status = ?,
        payment_method = ?,
        payment_date = ?,
        notes = ?,
        recorded_by = ?
      WHERE id = ?
    `).run(
      newPaid,
      newStatus,
      payment_method || 'Bank Transfer',
      payment_date || new Date().toISOString().slice(0, 10),
      (notes || '').trim(),
      req.user?.full_name || 'Admin',
      id
    );

    res.json({ updated: true, status: newStatus, amount_paid: newPaid });
  });

  app.get('/api/fees/:id/receipt/pdf', requireAuth, async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (req.user?.role === 'student') {
      const feeOwner = db.prepare('SELECT student_id FROM fees WHERE id = ?').get(id) as { student_id: number } | undefined;
      if (!feeOwner || feeOwner.student_id !== req.user.student_id) {
        res.status(403).json({ error: 'You may only download your own fee receipts.' });
        return;
      }
    }

    try {
      const pdfBuf = await generateReceiptPdfBuffer(id);
      if (!pdfBuf) {
        res.status(404).json({ error: 'Receipt not found.' });
        return;
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="receipt-${id}.pdf"`);
      res.send(pdfBuf);
    } catch {
      res.status(500).json({ error: 'Failed to generate receipt PDF.' });
    }
  });

  // --- Attendance Management ---
  app.get('/api/attendance', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);

    const rows = db.prepare(`
      SELECT
        a.id,
        s.id AS student_id,
        s.student_code,
        s.full_name AS student_name,
        r.room_number,
        ? AS attendance_date,
        COALESCE(a.status, 'Unmarked') AS status,
        COALESCE(a.remarks, '') AS remarks,
        a.marked_by
      FROM students s
      LEFT JOIN rooms r ON s.room_id = r.id
      LEFT JOIN attendance a ON a.student_id = s.id AND a.attendance_date = ?
      WHERE s.status = 'Active'
      ORDER BY r.room_number ASC, s.student_code ASC
    `).all(date, date);

    res.json({ date, records: rows });
  });

  app.post('/api/attendance/bulk', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const { date, entries } = req.body as {
      date?: string;
      entries?: Array<{ student_id: number; status: 'Present' | 'Absent' | 'On Leave'; remarks?: string }>;
    };

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(entries)) {
      res.status(400).json({ error: 'Valid date and attendance entries are required.' });
      return;
    }

    const upsert = db.prepare(`
      INSERT INTO attendance (student_id, attendance_date, status, remarks, marked_by)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(student_id, attendance_date) DO UPDATE SET
        status = excluded.status,
        remarks = excluded.remarks,
        marked_by = excluded.marked_by
    `);

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const entry of entries) {
        if (!['Present', 'Absent', 'On Leave'].includes(entry.status)) continue;
        upsert.run(
          Number(entry.student_id),
          date,
          entry.status,
          (entry.remarks || '').trim(),
          req.user?.full_name || 'Warden'
        );
      }
      db.exec('COMMIT');
      res.json({ saved: entries.length });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save attendance.' });
    }
  });

  app.get('/api/attendance/monthly', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : new Date().toISOString().slice(0, 7);

    const report = buildReportData('attendance', month);
    res.json({ month, summary: report.rows });
  });

  // --- Complaints Management ---
  app.get('/api/complaints', requireAuth, (req: AuthedRequest, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';

    if (req.user?.role === 'student') {
      if (!req.user.student_id) {
        res.json({ complaints: [] });
        return;
      }
      const rows = db.prepare(`
        SELECT c.*, s.student_code, s.full_name AS student_name, r.room_number
        FROM complaints c
        JOIN students s ON c.student_id = s.id
        LEFT JOIN rooms r ON s.room_id = r.id
        WHERE c.student_id = ?
        ORDER BY c.id DESC
      `).all(req.user.student_id);
      res.json({ complaints: rows });
      return;
    }

    let sql = `
      SELECT c.*, s.student_code, s.full_name AS student_name, r.room_number
      FROM complaints c
      JOIN students s ON c.student_id = s.id
      LEFT JOIN rooms r ON s.room_id = r.id
      WHERE 1=1
    `;
    const params: string[] = [];
    if (status !== 'all') {
      sql += ' AND c.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY c.id DESC';
    const complaints = db.prepare(sql).all(...params);
    res.json({ complaints });
  });

  app.post('/api/complaints', requireAuth, (req: AuthedRequest, res) => {
    const { student_id, category, priority, subject, description } = req.body as {
      student_id?: number;
      category?: string;
      priority?: 'Low' | 'Medium' | 'High';
      subject?: string;
      description?: string;
    };

    const targetStudentId = req.user?.role === 'student' ? req.user.student_id : Number(student_id);
    if (!targetStudentId || !category?.trim() || !subject?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Student, category, subject, and description are required.' });
      return;
    }

    const validPriority = priority && ['Low', 'Medium', 'High'].includes(priority) ? priority : 'Medium';
    const countRow = db.prepare('SELECT MAX(id) AS max_id FROM complaints').get() as { max_id: number | null };
    const ticketCode = `CMP-${new Date().getFullYear()}-${String((countRow.max_id ?? 0) + 1).padStart(2, '0')}`;

    const result = db.prepare(`
      INSERT INTO complaints (ticket_code, student_id, category, priority, subject, description, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Pending')
    `).run(ticketCode, targetStudentId, category.trim(), validPriority, subject.trim(), description.trim());

    res.status(201).json({ id: Number(result.lastInsertRowid), ticket_code: ticketCode });
  });

  app.patch('/api/complaints/:id', requireAuth, requireRole('admin', 'staff'), (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status, resolution_notes } = req.body as {
      status?: 'Pending' | 'In Progress' | 'Resolved';
      resolution_notes?: string;
    };

    if (!status || !['Pending', 'In Progress', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Valid status is required.' });
      return;
    }

    const resolvedAt = status === 'Resolved' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null;
    const info = db.prepare(`
      UPDATE complaints
      SET status = ?, resolution_notes = ?, resolved_at = ?, updated_by = ?
      WHERE id = ?
    `).run(status, (resolution_notes || '').trim(), resolvedAt, req.user?.full_name || 'Admin', id);

    if (info.changes === 0) {
      res.status(404).json({ error: 'Complaint ticket not found.' });
      return;
    }
    res.json({ updated: true });
  });

  // --- Reports & Exports (Excel + PDF) ---
  const VALID_REPORTS: ReportType[] = ['students', 'rooms', 'fees', 'pending_fees', 'attendance', 'complaints'];

  app.get('/api/reports/:type/preview', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const type = req.params.type as ReportType;
    if (!VALID_REPORTS.includes(type)) {
      res.status(400).json({ error: 'Unsupported report type.' });
      return;
    }
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    res.json(buildReportData(type, month));
  });

  app.get('/api/reports/:type/excel', requireAuth, requireRole('admin', 'staff'), (req, res) => {
    const type = req.params.type as ReportType;
    if (!VALID_REPORTS.includes(type)) {
      res.status(400).json({ error: 'Unsupported report type.' });
      return;
    }
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const buf = generateExcelBuffer(type, month);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="hostel_${type}_report.xlsx"`);
    res.send(buf);
  });

  app.get('/api/reports/:type/pdf', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
    const type = req.params.type as ReportType;
    if (!VALID_REPORTS.includes(type)) {
      res.status(400).json({ error: 'Unsupported report type.' });
      return;
    }
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    try {
      const buf = await generatePdfBuffer(type, month);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="hostel_${type}_report.pdf"`);
      res.send(buf);
    } catch {
      res.status(500).json({ error: 'Failed to generate PDF report.' });
    }
  });

  // --- Vite / Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HavenDesk Hostel Management System listening on http://localhost:${PORT}`);
  });
}

startServer();
