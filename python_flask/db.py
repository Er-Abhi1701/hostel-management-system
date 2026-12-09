import os
import sqlite3
from datetime import date, timedelta
from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, 'hostel_flask.db')


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON;')
    return conn


def init_db() -> None:
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL UNIQUE,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'student')),
            password_hash TEXT NOT NULL,
            student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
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
            amenities TEXT NOT NULL DEFAULT 'Wi-Fi, Study Desk, Wardrobe'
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
            address TEXT NOT NULL,
            admission_date TEXT NOT NULL,
            room_id INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
            status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Checked Out'))
        );

        CREATE TABLE IF NOT EXISTS fees (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            receipt_number TEXT NOT NULL UNIQUE,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            billing_month TEXT NOT NULL,
            amount_due REAL NOT NULL,
            amount_paid REAL NOT NULL DEFAULT 0,
            status TEXT NOT NULL CHECK (status IN ('Paid', 'Partial', 'Pending')),
            payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
            payment_date TEXT,
            notes TEXT NOT NULL DEFAULT '',
            UNIQUE(student_id, billing_month)
        );

        CREATE TABLE IF NOT EXISTS attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            attendance_date TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'On Leave')),
            remarks TEXT NOT NULL DEFAULT '',
            UNIQUE(student_id, attendance_date)
        );

        CREATE TABLE IF NOT EXISTS complaints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_code TEXT NOT NULL UNIQUE,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            category TEXT NOT NULL,
            priority TEXT NOT NULL DEFAULT 'Medium',
            subject TEXT NOT NULL,
            description TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
            resolution_notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
    """)
    conn.commit()
    conn.close()


def seed_sample_data() -> None:
    conn = get_db()
    if conn.execute('SELECT COUNT(*) FROM rooms').fetchone()[0] > 0:
        conn.close()
        return

    rooms = [
        ('101', 1, 'North Wing', 'Double', 2, 450.0, 'Active', 'Wi-Fi, Study Desk, Attached Bath'),
        ('102', 1, 'North Wing', 'Double', 2, 450.0, 'Active', 'Wi-Fi, Study Desk, Wardrobe'),
        ('201', 2, 'North Wing', 'Single', 1, 620.0, 'Active', 'Wi-Fi, AC, Attached Bath'),
        ('202', 2, 'South Wing', 'Triple', 3, 380.0, 'Active', 'Wi-Fi, Study Desk, Lockers'),
    ]
    conn.executemany(
        'INSERT INTO rooms (room_number, floor_number, wing, room_type, capacity, monthly_fee, status, amenities) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        rooms
    )

    r_map = {r['room_number']: r['id'] for r in conn.execute('SELECT id, room_number FROM rooms').fetchall()}
    today_str = date.today().isoformat()
    curr_month = date.today().strftime('%Y-%m')

    students = [
        ('HST-2026-001', 'Aarav Sharma', 'aarav.sharma@student.edu', '+1-555-234-8910', 'Male', 'Computer Science', '2nd Year', 'Rajesh Sharma', '+1-555-890-1122', '42 Maple Ave, Austin, TX', today_str, r_map['101'], 'Active'),
        ('HST-2026-002', 'Priya Patel', 'priya.patel@student.edu', '+1-555-234-8912', 'Female', 'Data Science', '2nd Year', 'Neha Patel', '+1-555-890-1124', '75 Cedar Ct, San Jose, CA', today_str, r_map['102'], 'Active'),
        ('HST-2026-003', 'Noah Kim', 'noah.kim@student.edu', '+1-555-234-8914', 'Male', 'Electrical Eng.', '4th Year', 'Min-Jae Kim', '+1-555-890-1126', '904 Pine Ter, Seattle, WA', today_str, r_map['201'], 'Active'),
    ]
    conn.executemany(
        '''INSERT INTO students (student_code, full_name, email, phone, gender, course, year_of_study,
           guardian_name, guardian_phone, address, admission_date, room_id, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
        students
    )

    st_rows = conn.execute('SELECT id FROM students').fetchall()
    fees = [
        (f'RCP-{curr_month.replace("-", "")}-1001', st_rows[0]['id'], curr_month, 450.0, 450.0, 'Paid', 'Bank Transfer', today_str, 'Settled'),
        (f'RCP-{curr_month.replace("-", "")}-1002', st_rows[1]['id'], curr_month, 450.0, 250.0, 'Partial', 'Card', today_str, 'Partial payment'),
        (f'RCP-{curr_month.replace("-", "")}-1003', st_rows[2]['id'], curr_month, 620.0, 0.0, 'Pending', 'Unpaid', None, 'Invoice generated'),
    ]
    conn.executemany(
        '''INSERT INTO fees (receipt_number, student_id, billing_month, amount_due, amount_paid, status, payment_method, payment_date, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)''',
        fees
    )

    for offset in range(3):
        d_str = (date.today() - timedelta(days=offset)).isoformat()
        for idx, st in enumerate(st_rows):
            st_status = 'Absent' if (offset == 1 and idx == 2) else 'Present'
            conn.execute(
                'INSERT INTO attendance (student_id, attendance_date, status, remarks) VALUES (?, ?, ?, ?)',
                (st['id'], d_str, st_status, '')
            )

    conn.execute(
        '''INSERT INTO complaints (ticket_code, student_id, category, priority, subject, description, status)
           VALUES ('CMP-2026-01', ?, 'Internet / Wi-Fi', 'High', 'Weak signal in Room 101', 'Evening Wi-Fi drops after 8 PM.', 'Pending')''',
        (st_rows[0]['id'],)
    )
    conn.commit()
    conn.close()


def create_initial_users(admin_name: str, admin_email: str, admin_password: str, staff_password: str, student_password: str) -> None:
    seed_sample_data()
    conn = get_db()
    if conn.execute('SELECT COUNT(*) FROM users').fetchone()[0] > 0:
        conn.close()
        return

    conn.execute(
        'INSERT INTO users (username, email, full_name, role, password_hash, student_id) VALUES (?, ?, ?, ?, ?, NULL)',
        ('admin', admin_email.lower(), admin_name, 'admin', generate_password_hash(admin_password))
    )
    conn.execute(
        'INSERT INTO users (username, email, full_name, role, password_hash, student_id) VALUES (?, ?, ?, ?, ?, NULL)',
        ('warden', 'warden@hostel.edu', 'Chief Warden', 'staff', generate_password_hash(staff_password))
    )
    first_student = conn.execute('SELECT id, student_code, email, full_name FROM students LIMIT 1').fetchone()
    if first_student:
        conn.execute(
            'INSERT INTO users (username, email, full_name, role, password_hash, student_id) VALUES (?, ?, ?, ?, ?, ?)',
            (first_student['student_code'].lower(), first_student['email'].lower(), first_student['full_name'], 'student', generate_password_hash(student_password), first_student['id'])
        )
    conn.commit()
    conn.close()
