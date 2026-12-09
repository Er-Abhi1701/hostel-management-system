import io
import os
import secrets
from datetime import date
from functools import wraps

import pandas as pd
from flask import Flask, flash, redirect, render_template, request, send_file, session, url_for
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet
from werkzeug.security import check_password_hash

from db import create_initial_users, get_db, init_db

app = Flask(__name__)
app.secret_key = os.environ.get('FLASK_SECRET_KEY') or secrets.token_hex(32)

init_db()
if os.environ.get('ADMIN_PASSCODE'):
    pw = os.environ['ADMIN_PASSCODE']
    create_initial_users('Hostel Administrator', 'admin@hostel.edu', pw, pw, pw)


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if 'user_id' not in session:
            return redirect(url_for('login'))
        return fn(*args, **kwargs)
    return wrapper


def role_required(*roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if session.get('role') not in roles:
                flash('Permission denied for your account role.', 'danger')
                return redirect(url_for('dashboard'))
            return fn(*args, **kwargs)
        return wrapper
    return decorator


@app.route('/login', methods=['GET', 'POST'])
def login():
    conn = get_db()
    user_count = conn.execute('SELECT COUNT(*) FROM users').fetchone()[0]
    conn.close()

    if user_count == 0:
        if request.method == 'POST':
            admin_name = request.form.get('admin_name', 'Hostel Admin').strip()
            admin_email = request.form.get('admin_email', 'admin@hostel.edu').strip()
            admin_pw = request.form.get('admin_password', '')
            if len(admin_pw) < 6:
                flash('Password must be at least 6 characters.', 'danger')
                return render_template('login.html', setup_mode=True)
            create_initial_users(admin_name, admin_email, admin_pw, admin_pw, admin_pw)
            flash('Portal initialized! Please sign in.', 'success')
            return redirect(url_for('login'))
        return render_template('login.html', setup_mode=True)

    if request.method == 'POST':
        identifier = request.form.get('identifier', '').strip().lower()
        password = request.form.get('password', '')
        conn = get_db()
        user = conn.execute(
            'SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?',
            (identifier, identifier)
        ).fetchone()
        conn.close()
        if not user or not check_password_hash(user['password_hash'], password):
            flash('Invalid email/username or password.', 'danger')
            return render_template('login.html', setup_mode=False)

        session['user_id'] = user['id']
        session['full_name'] = user['full_name']
        session['role'] = user['role']
        session['student_id'] = user['student_id']
        return redirect(url_for('dashboard'))

    return render_template('login.html', setup_mode=False)


@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))


@app.route('/')
@login_required
def dashboard():
    conn = get_db()
    if session.get('role') == 'student':
        st = conn.execute(
            'SELECT s.*, r.room_number, r.floor_number FROM students s LEFT JOIN rooms r ON s.room_id = r.id WHERE s.id = ?',
            (session.get('student_id'),)
        ).fetchone()
        fees = conn.execute('SELECT * FROM fees WHERE student_id = ? ORDER BY billing_month DESC', (session.get('student_id'),)).fetchall()
        complaints = conn.execute('SELECT * FROM complaints WHERE student_id = ? ORDER BY id DESC', (session.get('student_id'),)).fetchall()
        conn.close()
        return render_template('dashboard.html', student_view=True, student=st, fees=fees, complaints=complaints)

    curr_month = date.today().strftime('%Y-%m')
    total_students = conn.execute("SELECT COUNT(*) FROM students WHERE status = 'Active'").fetchone()[0]
    total_rooms = conn.execute('SELECT COUNT(*) FROM rooms').fetchone()[0]
    rooms_occ = conn.execute("""
        SELECT r.id, r.capacity, r.status, COUNT(s.id) AS occ
        FROM rooms r LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
        GROUP BY r.id
    """).fetchall()
    occupied_rooms = sum(1 for r in rooms_occ if r['occ'] > 0)
    available_rooms = sum(1 for r in rooms_occ if r['status'] == 'Active' and r['occ'] < r['capacity'])
    occupied_beds = sum(r['occ'] for r in rooms_occ)
    total_beds = sum(r['capacity'] for r in rooms_occ if r['status'] == 'Active')
    monthly_fees = conn.execute('SELECT COALESCE(SUM(amount_paid), 0) FROM fees WHERE billing_month = ?', (curr_month,)).fetchone()[0]
    pending_fees = conn.execute("SELECT COALESCE(SUM(amount_due - amount_paid), 0) FROM fees WHERE status IN ('Pending', 'Partial')").fetchone()[0]

    recent_students = conn.execute('SELECT s.*, r.room_number FROM students s LEFT JOIN rooms r ON s.room_id = r.id ORDER BY s.id DESC LIMIT 5').fetchall()
    recent_fees = conn.execute('SELECT f.*, s.full_name FROM fees f JOIN students s ON f.student_id = s.id WHERE f.amount_paid > 0 ORDER BY f.id DESC LIMIT 5').fetchall()
    fee_chart = conn.execute('SELECT billing_month, SUM(amount_paid) AS paid, SUM(amount_due - amount_paid) AS pending FROM fees GROUP BY billing_month ORDER BY billing_month ASC LIMIT 6').fetchall()
    conn.close()

    return render_template(
        'dashboard.html',
        student_view=False,
        stats={
            'total_students': total_students,
            'total_rooms': total_rooms,
            'available_rooms': available_rooms,
            'occupied_rooms': occupied_rooms,
            'occupied_beds': occupied_beds,
            'available_beds': max(0, total_beds - occupied_beds),
            'monthly_fees': monthly_fees,
            'pending_fees': pending_fees,
        },
        recent_students=recent_students,
        recent_fees=recent_fees,
        fee_chart=[dict(r) for r in fee_chart],
    )


@app.route('/students', methods=['GET', 'POST'])
@login_required
@role_required('admin', 'staff')
def students():
    conn = get_db()
    if request.method == 'POST':
        max_id = conn.execute('SELECT COALESCE(MAX(id), 0) FROM students').fetchone()[0]
        code = f"HST-{date.today().year}-{max_id + 1:03d}"
        room_id = request.form.get('room_id') or None
        conn.execute(
            '''INSERT INTO students (student_code, full_name, email, phone, gender, course, year_of_study,
               guardian_name, guardian_phone, address, admission_date, room_id, status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')''',
            (
                code,
                request.form['full_name'].strip(),
                request.form['email'].strip().lower(),
                request.form['phone'].strip(),
                request.form.get('gender', 'Male'),
                request.form['course'].strip(),
                request.form.get('year_of_study', '1st Year'),
                request.form['guardian_name'].strip(),
                request.form['guardian_phone'].strip(),
                request.form['address'].strip(),
                request.form.get('admission_date') or date.today().isoformat(),
                room_id,
            )
        )
        conn.commit()
        flash(f'Student {code} registered successfully.', 'success')
        return redirect(url_for('students'))

    q = request.args.get('q', '').strip().lower()
    if q:
        like = f'%{q}%'
        rows = conn.execute(
            '''SELECT s.*, r.room_number FROM students s LEFT JOIN rooms r ON s.room_id = r.id
               WHERE lower(s.full_name) LIKE ? OR lower(s.student_code) LIKE ? ORDER BY s.id DESC''',
            (like, like)
        ).fetchall()
    else:
        rows = conn.execute('SELECT s.*, r.room_number FROM students s LEFT JOIN rooms r ON s.room_id = r.id ORDER BY s.id DESC').fetchall()

    rooms = conn.execute("""
        SELECT r.*, (r.capacity - COUNT(s.id)) AS free_beds
        FROM rooms r LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
        WHERE r.status = 'Active' GROUP BY r.id HAVING free_beds > 0
    """).fetchall()
    conn.close()
    return render_template('students.html', students=rows, rooms=rooms, q=q)


@app.route('/students/delete/<int:student_id>', methods=['POST'])
@login_required
@role_required('admin')
def delete_student(student_id):
    conn = get_db()
    conn.execute('DELETE FROM students WHERE id = ?', (student_id,))
    conn.commit()
    conn.close()
    flash('Student record deleted.', 'info')
    return redirect(url_for('students'))


@app.route('/rooms', methods=['GET', 'POST'])
@login_required
@role_required('admin', 'staff')
def rooms():
    conn = get_db()
    if request.method == 'POST':
        action = request.form.get('action', 'create')
        if action == 'allocate':
            conn.execute('UPDATE students SET room_id = ? WHERE id = ?', (request.form['room_id'], request.form['student_id']))
            conn.commit()
            flash('Room allocated / transferred successfully.', 'success')
        else:
            conn.execute(
                'INSERT INTO rooms (room_number, floor_number, wing, room_type, capacity, monthly_fee) VALUES (?, ?, ?, ?, ?, ?)',
                (
                    request.form['room_number'].strip(),
                    int(request.form['floor_number']),
                    request.form.get('wing', 'North Wing'),
                    request.form.get('room_type', 'Double'),
                    int(request.form['capacity']),
                    float(request.form['monthly_fee']),
                )
            )
            conn.commit()
            flash('Room added successfully.', 'success')
        return redirect(url_for('rooms'))

    rows = conn.execute("""
        SELECT r.*, COUNT(s.id) AS occupied_beds, (r.capacity - COUNT(s.id)) AS available_beds
        FROM rooms r LEFT JOIN students s ON s.room_id = r.id AND s.status = 'Active'
        GROUP BY r.id ORDER BY r.floor_number ASC, r.room_number ASC
    """).fetchall()
    active_students = conn.execute("SELECT id, student_code, full_name FROM students WHERE status = 'Active'").fetchall()
    conn.close()
    return render_template('rooms.html', rooms=rows, students=active_students)


@app.route('/fees', methods=['GET', 'POST'])
@login_required
@role_required('admin', 'staff')
def fees():
    conn = get_db()
    if request.method == 'POST':
        student_id = int(request.form['student_id'])
        month = request.form['billing_month']
        due = float(request.form['amount_due'])
        paid = float(request.form['amount_paid'])
        status = 'Paid' if paid >= due else ('Partial' if paid > 0 else 'Pending')
        receipt = f"RCP-{month.replace('-', '')}-{secrets.randbelow(9000) + 1000}"
        conn.execute(
            '''INSERT INTO fees (receipt_number, student_id, billing_month, amount_due, amount_paid, status, payment_method, payment_date)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
            (receipt, student_id, month, due, paid, status, request.form.get('payment_method', 'Bank Transfer'), date.today().isoformat() if paid > 0 else None)
        )
        conn.commit()
        flash(f'Fee recorded ({receipt}).', 'success')
        return redirect(url_for('fees'))

    rows = conn.execute("""
        SELECT f.*, (f.amount_due - f.amount_paid) AS balance, s.student_code, s.full_name
        FROM fees f JOIN students s ON f.student_id = s.id
        ORDER BY f.billing_month DESC, f.id DESC
    """).fetchall()
    active_students = conn.execute("SELECT id, student_code, full_name FROM students WHERE status = 'Active'").fetchall()
    conn.close()
    return render_template('fees.html', fees=rows, students=active_students, default_month=date.today().strftime('%Y-%m'))


@app.route('/attendance', methods=['GET', 'POST'])
@login_required
@role_required('admin', 'staff')
def attendance():
    conn = get_db()
    target_date = request.args.get('date') or date.today().isoformat()
    if request.method == 'POST':
        target_date = request.form['attendance_date']
        students = conn.execute("SELECT id FROM students WHERE status = 'Active'").fetchall()
        for st in students:
            st_status = request.form.get(f"status_{st['id']}", 'Present')
            conn.execute(
                '''INSERT INTO attendance (student_id, attendance_date, status) VALUES (?, ?, ?)
                   ON CONFLICT(student_id, attendance_date) DO UPDATE SET status = excluded.status''',
                (st['id'], target_date, st_status)
            )
        conn.commit()
        flash(f'Attendance saved for {target_date}.', 'success')
        return redirect(url_for('attendance', date=target_date))

    rows = conn.execute("""
        SELECT s.id, s.student_code, s.full_name, COALESCE(a.status, 'Present') AS status
        FROM students s
        LEFT JOIN attendance a ON a.student_id = s.id AND a.attendance_date = ?
        WHERE s.status = 'Active' ORDER BY s.student_code ASC
    """, (target_date,)).fetchall()
    conn.close()
    return render_template('attendance.html', records=rows, target_date=target_date)


@app.route('/complaints', methods=['GET', 'POST'])
@login_required
def complaints():
    conn = get_db()
    if request.method == 'POST':
        action = request.form.get('action', 'create')
        if action == 'update' and session.get('role') in ('admin', 'staff'):
            conn.execute(
                'UPDATE complaints SET status = ?, resolution_notes = ? WHERE id = ?',
                (request.form['status'], request.form.get('resolution_notes', ''), request.form['complaint_id'])
            )
            conn.commit()
            flash('Complaint status updated.', 'success')
        else:
            st_id = session.get('student_id') if session.get('role') == 'student' else request.form.get('student_id')
            max_c = conn.execute('SELECT COALESCE(MAX(id), 0) FROM complaints').fetchone()[0]
            code = f"CMP-{date.today().year}-{max_c + 1:02d}"
            conn.execute(
                'INSERT INTO complaints (ticket_code, student_id, category, priority, subject, description) VALUES (?, ?, ?, ?, ?, ?)',
                (code, st_id, request.form['category'], request.form.get('priority', 'Medium'), request.form['subject'], request.form['description'])
            )
            conn.commit()
            flash(f'Complaint {code} submitted.', 'success')
        return redirect(url_for('complaints'))

    if session.get('role') == 'student':
        rows = conn.execute('SELECT c.*, s.full_name FROM complaints c JOIN students s ON c.student_id = s.id WHERE c.student_id = ? ORDER BY c.id DESC', (session.get('student_id'),)).fetchall()
    else:
        rows = conn.execute('SELECT c.*, s.full_name FROM complaints c JOIN students s ON c.student_id = s.id ORDER BY c.id DESC').fetchall()
    active_students = conn.execute("SELECT id, student_code, full_name FROM students WHERE status = 'Active'").fetchall()
    conn.close()
    return render_template('complaints.html', complaints=rows, students=active_students)


def _fetch_report_df(report_type: str) -> tuple[str, pd.DataFrame]:
    conn = get_db()
    queries = {
        'students': ('Student Details Report', 'SELECT student_code, full_name, email, phone, course, admission_date, status FROM students'),
        'rooms': ('Room Occupancy Report', 'SELECT r.room_number, r.floor_number, r.room_type, r.capacity, COUNT(s.id) AS occupied, r.monthly_fee FROM rooms r LEFT JOIN students s ON s.room_id = r.id GROUP BY r.id'),
        'fees': ('Fee Collection Report', 'SELECT f.receipt_number, s.full_name, f.billing_month, f.amount_due, f.amount_paid, f.status FROM fees f JOIN students s ON f.student_id = s.id'),
        'pending_fees': ('Pending Payments Report', "SELECT f.receipt_number, s.full_name, f.billing_month, (f.amount_due - f.amount_paid) AS balance, f.status FROM fees f JOIN students s ON f.student_id = s.id WHERE f.status != 'Paid'"),
        'attendance': ('Attendance Report', 'SELECT s.student_code, s.full_name, a.attendance_date, a.status FROM attendance a JOIN students s ON a.student_id = s.id ORDER BY a.attendance_date DESC'),
        'complaints': ('Complaints Report', 'SELECT c.ticket_code, s.full_name, c.category, c.priority, c.subject, c.status FROM complaints c JOIN students s ON c.student_id = s.id'),
    }
    title, sql = queries.get(report_type, queries['students'])
    df = pd.read_sql_query(sql, conn)
    conn.close()
    return title, df


@app.route('/reports')
@login_required
@role_required('admin', 'staff')
def reports():
    report_type = request.args.get('type', 'students')
    title, df = _fetch_report_df(report_type)
    return render_template('reports.html', title=title, report_type=report_type, columns=df.columns.tolist(), rows=df.values.tolist())


@app.route('/reports/export/<report_type>/<fmt>')
@login_required
@role_required('admin', 'staff')
def export_report(report_type, fmt):
    title, df = _fetch_report_df(report_type)
    if fmt == 'excel':
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine='openpyxl') as writer:
            df.to_excel(writer, index=False, sheet_name='Report')
        buf.seek(0)
        return send_file(buf, as_attachment=True, download_name=f'{report_type}_report.xlsx', mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4))
    styles = getSampleStyleSheet()
    elements = [Paragraph(title, styles['Heading2']), Spacer(1, 12)]
    data = [df.columns.tolist()] + df.astype(str).values.tolist()
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#f1f5f9')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor('#0f172a')),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#cbd5e1')),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
    ]))
    elements.append(table)
    doc.build(elements)
    buf.seek(0)
    return send_file(buf, as_attachment=True, download_name=f'{report_type}_report.pdf', mimetype='application/pdf')


if __name__ == '__main__':
    app.run(debug=False, host='0.0.0.0', port=5000)
