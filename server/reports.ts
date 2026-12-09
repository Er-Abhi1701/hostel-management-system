import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import { db } from './db.ts';
import type { ReportType } from '../src/types.ts';

interface ReportTable {
  title: string;
  subtitle: string;
  columns: Array<{ header: string; key: string; width: number }>;
  rows: Array<Record<string, string | number>>;
}

export function buildReportData(type: ReportType, month?: string): ReportTable {
  const targetMonth = month && /^\d{4}-\d{2}$/.test(month)
    ? month
    : new Date().toISOString().slice(0, 7);

  switch (type) {
    case 'students': {
      const rows = db.prepare(`
        SELECT
          s.student_code,
          s.full_name,
          s.email,
          s.phone,
          s.course,
          s.year_of_study,
          COALESCE(r.room_number, 'Unassigned') AS room_number,
          s.guardian_name,
          s.guardian_phone,
          s.admission_date,
          s.status
        FROM students s
        LEFT JOIN rooms r ON s.room_id = r.id
        ORDER BY s.student_code ASC
      `).all() as Array<Record<string, string | number>>;

      return {
        title: 'Student Directory Report',
        subtitle: `All registered hostel students (${rows.length} records)`,
        columns: [
          { header: 'Student ID', key: 'student_code', width: 15 },
          { header: 'Full Name', key: 'full_name', width: 20 },
          { header: 'Course', key: 'course', width: 18 },
          { header: 'Phone', key: 'phone', width: 16 },
          { header: 'Room', key: 'room_number', width: 10 },
          { header: 'Guardian', key: 'guardian_name', width: 18 },
          { header: 'Admission', key: 'admission_date', width: 13 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows,
      };
    }

    case 'rooms': {
      const rows = db.prepare(`
        SELECT
          r.room_number,
          r.floor_number,
          r.wing,
          r.room_type,
          r.capacity,
          COUNT(s.id) AS occupied_beds,
          (r.capacity - COUNT(s.id)) AS available_beds,
          r.monthly_fee,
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
      `).all() as Array<Record<string, string | number>>;

      return {
        title: 'Room Occupancy Report',
        subtitle: `Floor-wise bed capacity & allocation (${rows.length} rooms)`,
        columns: [
          { header: 'Room No.', key: 'room_number', width: 11 },
          { header: 'Floor', key: 'floor_number', width: 8 },
          { header: 'Wing', key: 'wing', width: 14 },
          { header: 'Type', key: 'room_type', width: 11 },
          { header: 'Capacity', key: 'capacity', width: 10 },
          { header: 'Occupied', key: 'occupied_beds', width: 10 },
          { header: 'Available', key: 'available_beds', width: 10 },
          { header: 'Monthly Fee ($)', key: 'monthly_fee', width: 15 },
          { header: 'Status', key: 'availability_status', width: 18 },
        ],
        rows,
      };
    }

    case 'fees': {
      const rows = db.prepare(`
        SELECT
          f.receipt_number,
          s.student_code,
          s.full_name AS student_name,
          COALESCE(r.room_number, 'Unassigned') AS room_number,
          f.billing_month,
          f.amount_due,
          f.amount_paid,
          (f.amount_due - f.amount_paid) AS balance,
          f.status,
          f.payment_method,
          COALESCE(f.payment_date, '—') AS payment_date
        FROM fees f
        JOIN students s ON f.student_id = s.id
        LEFT JOIN rooms r ON s.room_id = r.id
        WHERE f.billing_month = ?
        ORDER BY f.status ASC, s.student_code ASC
      `).all(targetMonth) as Array<Record<string, string | number>>;

      return {
        title: 'Monthly Fee Collection Report',
        subtitle: `Billing period: ${targetMonth} (${rows.length} invoices)`,
        columns: [
          { header: 'Receipt #', key: 'receipt_number', width: 18 },
          { header: 'Student ID', key: 'student_code', width: 14 },
          { header: 'Student Name', key: 'student_name', width: 20 },
          { header: 'Room', key: 'room_number', width: 9 },
          { header: 'Due ($)', key: 'amount_due', width: 10 },
          { header: 'Paid ($)', key: 'amount_paid', width: 10 },
          { header: 'Balance ($)', key: 'balance', width: 12 },
          { header: 'Status', key: 'status', width: 10 },
          { header: 'Paid Date', key: 'payment_date', width: 13 },
        ],
        rows,
      };
    }

    case 'pending_fees': {
      const rows = db.prepare(`
        SELECT
          f.receipt_number,
          s.student_code,
          s.full_name AS student_name,
          s.phone,
          COALESCE(r.room_number, 'Unassigned') AS room_number,
          f.billing_month,
          f.amount_due,
          f.amount_paid,
          (f.amount_due - f.amount_paid) AS balance,
          f.status
        FROM fees f
        JOIN students s ON f.student_id = s.id
        LEFT JOIN rooms r ON s.room_id = r.id
        WHERE f.status IN ('Pending', 'Partial')
        ORDER BY f.billing_month DESC, balance DESC
      `).all() as Array<Record<string, string | number>>;

      return {
        title: 'Pending & Partial Fee Report',
        subtitle: `Outstanding balances across all months (${rows.length} records)`,
        columns: [
          { header: 'Receipt #', key: 'receipt_number', width: 18 },
          { header: 'Student ID', key: 'student_code', width: 14 },
          { header: 'Student Name', key: 'student_name', width: 20 },
          { header: 'Phone', key: 'phone', width: 16 },
          { header: 'Month', key: 'billing_month', width: 11 },
          { header: 'Due ($)', key: 'amount_due', width: 10 },
          { header: 'Paid ($)', key: 'amount_paid', width: 10 },
          { header: 'Balance ($)', key: 'balance', width: 12 },
          { header: 'Status', key: 'status', width: 10 },
        ],
        rows,
      };
    }

    case 'attendance': {
      const rows = db.prepare(`
        SELECT
          s.student_code,
          s.full_name AS student_name,
          COALESCE(r.room_number, 'Unassigned') AS room_number,
          SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_days,
          SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_days,
          SUM(CASE WHEN a.status = 'On Leave' THEN 1 ELSE 0 END) AS leave_days,
          COUNT(a.id) AS total_marked,
          CASE
            WHEN COUNT(a.id) = 0 THEN 0
            ELSE ROUND(SUM(CASE WHEN a.status = 'Present' THEN 1.0 ELSE 0.0 END) * 100.0 / COUNT(a.id), 1)
          END AS attendance_rate
        FROM students s
        LEFT JOIN rooms r ON s.room_id = r.id
        LEFT JOIN attendance a ON a.student_id = s.id AND substr(a.attendance_date, 1, 7) = ?
        WHERE s.status = 'Active'
        GROUP BY s.id
        ORDER BY s.student_code ASC
      `).all(targetMonth) as Array<Record<string, string | number>>;

      return {
        title: 'Monthly Attendance Summary Report',
        subtitle: `Attendance breakdown for ${targetMonth} (${rows.length} active students)`,
        columns: [
          { header: 'Student ID', key: 'student_code', width: 15 },
          { header: 'Student Name', key: 'student_name', width: 22 },
          { header: 'Room', key: 'room_number', width: 10 },
          { header: 'Present', key: 'present_days', width: 10 },
          { header: 'Absent', key: 'absent_days', width: 10 },
          { header: 'On Leave', key: 'leave_days', width: 10 },
          { header: 'Total Marked', key: 'total_marked', width: 13 },
          { header: 'Rate (%)', key: 'attendance_rate', width: 11 },
        ],
        rows,
      };
    }

    case 'complaints': {
      const rows = db.prepare(`
        SELECT
          c.ticket_code,
          s.student_code,
          s.full_name AS student_name,
          COALESCE(r.room_number, 'N/A') AS room_number,
          c.category,
          c.priority,
          c.subject,
          c.status,
          substr(c.created_at, 1, 10) AS filed_date
        FROM complaints c
        JOIN students s ON c.student_id = s.id
        LEFT JOIN rooms r ON s.room_id = r.id
        ORDER BY c.created_at DESC
      `).all() as Array<Record<string, string | number>>;

      return {
        title: 'Complaints & Maintenance Report',
        subtitle: `All logged student issues & resolution status (${rows.length} tickets)`,
        columns: [
          { header: 'Ticket #', key: 'ticket_code', width: 14 },
          { header: 'Student', key: 'student_name', width: 18 },
          { header: 'Room', key: 'room_number', width: 8 },
          { header: 'Category', key: 'category', width: 16 },
          { header: 'Priority', key: 'priority', width: 10 },
          { header: 'Subject', key: 'subject', width: 26 },
          { header: 'Status', key: 'status', width: 12 },
          { header: 'Filed Date', key: 'filed_date', width: 12 },
        ],
        rows,
      };
    }
  }
}

export function generateExcelBuffer(type: ReportType, month?: string): Buffer {
  const report = buildReportData(type, month);
  const formattedRows = report.rows.map((row) => {
    const obj: Record<string, string | number> = {};
    for (const col of report.columns) {
      obj[col.header] = row[col.key] ?? '';
    }
    return obj;
  });

  const worksheet = XLSX.utils.json_to_sheet(formattedRows.length > 0 ? formattedRows : [
    Object.fromEntries(report.columns.map((c) => [c.header, 'No records found']))
  ]);

  worksheet['!cols'] = report.columns.map((c) => ({ wch: c.width }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, report.title.slice(0, 31));
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function generatePdfBuffer(type: ReportType, month?: string): Promise<Buffer> {
  const report = buildReportData(type, month);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fillColor('#0f172a').fontSize(18).font('Helvetica-Bold').text('HavenDesk Hostel Management System');
    doc.moveDown(0.2);
    doc.fillColor('#2563eb').fontSize(13).font('Helvetica-Bold').text(report.title);
    doc.fillColor('#64748b').fontSize(9).font('Helvetica').text(
      `${report.subtitle}  |  Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`
    );
    doc.moveDown(0.8);

    const startX = 36;
    const usableWidth = doc.page.width - 72;
    const totalColWeight = report.columns.reduce((sum, c) => sum + c.width, 0);
    const colWidths = report.columns.map((c) => (c.width / totalColWeight) * usableWidth);

    const drawHeaderRow = (y: number) => {
      doc.rect(startX, y, usableWidth, 22).fill('#f1f5f9');
      doc.fillColor('#0f172a').fontSize(8.5).font('Helvetica-Bold');
      let x = startX + 6;
      report.columns.forEach((col, idx) => {
        doc.text(col.header, x, y + 7, { width: colWidths[idx] - 10, ellipsis: true, lineBreak: false });
        x += colWidths[idx];
      });
      return y + 22;
    };

    let currentY = drawHeaderRow(doc.y);

    if (report.rows.length === 0) {
      doc.fillColor('#64748b').fontSize(10).font('Helvetica').text('No records available for the selected criteria.', startX, currentY + 12);
    } else {
      report.rows.forEach((row, rowIdx) => {
        if (currentY > doc.page.height - 55) {
          doc.addPage({ margin: 36, size: 'A4', layout: 'landscape' });
          currentY = drawHeaderRow(36);
        }

        if (rowIdx % 2 === 1) {
          doc.rect(startX, currentY, usableWidth, 20).fill('#f8fafc');
        }

        doc.fillColor('#1e293b').fontSize(8.5).font('Helvetica');
        let x = startX + 6;
        report.columns.forEach((col, idx) => {
          const val = row[col.key] !== null && row[col.key] !== undefined ? String(row[col.key]) : '';
          doc.text(val, x, currentY + 6, { width: colWidths[idx] - 10, ellipsis: true, lineBreak: false });
          x += colWidths[idx];
        });

        doc.moveTo(startX, currentY + 20).lineTo(startX + usableWidth, currentY + 20).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
        currentY += 20;
      });
    }

    doc.end();
  });
}

export function generateReceiptPdfBuffer(feeId: number): Promise<Buffer | null> {
  const row = db.prepare(`
    SELECT
      f.*,
      (f.amount_due - f.amount_paid) AS balance,
      s.student_code,
      s.full_name AS student_name,
      s.email AS student_email,
      s.phone AS student_phone,
      s.course,
      COALESCE(r.room_number, 'Unassigned') AS room_number,
      r.floor_number
    FROM fees f
    JOIN students s ON f.student_id = s.id
    LEFT JOIN rooms r ON s.room_id = r.id
    WHERE f.id = ?
  `).get(feeId) as Record<string, string | number | null> | undefined;

  if (!row) return Promise.resolve(null);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Top Header
    doc.fillColor('#2563eb').fontSize(20).font('Helvetica-Bold').text('HavenDesk Hostel Administration');
    doc.fillColor('#64748b').fontSize(10).font('Helvetica').text('Official Hostel Fee Payment Receipt');
    doc.moveDown(0.5);
    doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor('#cbd5e1').lineWidth(1).stroke();
    doc.moveDown(1);

    // Receipt Info Box
    const boxTop = doc.y;
    doc.rect(48, boxTop, doc.page.width - 96, 64).fill('#f8fafc').stroke('#e2e8f0');
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text(`Receipt Number: ${row.receipt_number}`, 64, boxTop + 14);
    doc.font('Helvetica').fillColor('#475569').text(`Billing Month: ${row.billing_month}`, 64, boxTop + 34);
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(`Status: ${row.status}`, 360, boxTop + 14);
    doc.font('Helvetica').fillColor('#475569').text(`Payment Date: ${row.payment_date || 'Pending'}`, 360, boxTop + 34);

    doc.y = boxTop + 88;

    // Student Details
    doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text('Student Details', 48);
    doc.moveDown(0.4);
    doc.fontSize(10).font('Helvetica').fillColor('#334155');
    doc.text(`Student Name: ${row.student_name} (${row.student_code})`);
    doc.text(`Course: ${row.course}`);
    doc.text(`Room Allocated: Room ${row.room_number}${row.floor_number ? ` (Floor ${row.floor_number})` : ''}`);
    doc.text(`Contact: ${row.student_phone} | ${row.student_email}`);
    doc.moveDown(1.2);

    // Financial Breakdown Table
    doc.fillColor('#0f172a').fontSize(12).font('Helvetica-Bold').text('Payment Summary', 48);
    doc.moveDown(0.5);

    const tableY = doc.y;
    const width = doc.page.width - 96;
    const items = [
      ['Monthly Hostel Accommodation & Utilities Fee', `$${Number(row.amount_due).toFixed(2)}`],
      ['Amount Paid', `$${Number(row.amount_paid).toFixed(2)}`],
      ['Remaining Balance', `$${Number(row.balance).toFixed(2)}`],
      ['Payment Method', String(row.payment_method || 'N/A')],
    ];

    items.forEach(([label, val], idx) => {
      const y = tableY + idx * 28;
      doc.rect(48, y, width, 28).fill(idx % 2 === 0 ? '#ffffff' : '#f8fafc').stroke('#e2e8f0');
      doc.fillColor('#334155').fontSize(10).font(idx === 2 ? 'Helvetica-Bold' : 'Helvetica').text(label, 60, y + 9);
      doc.fillColor('#0f172a').font(idx === 2 ? 'Helvetica-Bold' : 'Helvetica').text(val, 48, y + 9, { width: width - 20, align: 'right' });
    });

    doc.y = tableY + items.length * 28 + 24;
    if (row.notes) {
      doc.fillColor('#64748b').fontSize(9.5).font('Helvetica').text(`Notes: ${row.notes}`, 48);
      doc.moveDown(1);
    }

    doc.fillColor('#94a3b8').fontSize(8.5).text(
      `Recorded by: ${row.recorded_by}  |  Generated electronically via HavenDesk Hostel Management System.`,
      48,
      doc.page.height - 72,
      { align: 'center', width: doc.page.width - 96 }
    );

    doc.end();
  });
}
