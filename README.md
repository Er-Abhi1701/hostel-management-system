# HavenDesk — Hostel Management System

A clean, pure-white themed Hostel Management System featuring a live full-stack web dashboard (`server.ts` + React + SQLite + Chart.js + `.xlsx`/`.pdf` exports) **and** a complete standalone Python Flask application (`python_flask/`).

## Features
- **Role-Based Login & Security**: Admin, Staff (Warden), and Student portals with salted `scrypt` / `werkzeug` password hashing and role-protected endpoints.
- **Dashboard**: Total Students, Total/Available/Occupied Rooms, Monthly Collected & Pending Fees, Monthly Fee Collection graph, Room Occupancy chart, Student Statistics chart, Recent Registrations, and Recent Fee Payments.
- **Student Management**: Add, edit, delete, profile inspection, auto-generated Student IDs (`HST-YYYY-XXX`), guardian details, search, and filters.
- **Room Management**: Floor-wise room inventory, bed capacity tracking, student room allocation, and room transfer history.
- **Fee Management**: Bulk monthly invoice generation, partial/full payment recording, pending fee tracking, and downloadable PDF payment receipts.
- **Attendance Management**: Daily roll call marking (`Present`, `Absent`, `On Leave`) and monthly percentage summaries.
- **Complaints Management**: Student complaint submission and admin/staff resolution workflow.
- **Reports & Export**: Student details, Room occupancy, Fee collection, Pending payments, Attendance, and Complaints exported to **Excel (`.xlsx`)** and **PDF (`.pdf`)**.

---

## 1. Running the Live Web Preview (Node.js + SQLite)
```bash
npm install
npm run dev
```
The app initializes `data/hostel.db` automatically and serves on `http://localhost:3000`.
On first launch (when `ADMIN_PASSCODE` is unset), complete the one-time **Portal Setup** form to set your Admin password and seed sample hostel records (including `warden@hostel.edu` and `aarav.sharma@student.edu`).

---

## 2. Running the Python Flask Version (`python_flask/`)

### Database & Environment Setup
```bash
cd python_flask
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### Start the Flask Server
```bash
python app.py
```
Open `http://localhost:5000`. The SQLite database (`hostel_flask.db`) and sample hostel data are created automatically on startup. On first visit to `/login`, initialize your Admin account (or set `ADMIN_PASSCODE` in your environment beforehand).
