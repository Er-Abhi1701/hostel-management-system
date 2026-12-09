import { useEffect, useState } from 'react';
import { Check, Save, Calendar, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { AttendanceMonthlySummary, AttendanceRecord } from '../types';

export function AttendanceView() {
  const [subTab, setSubTab] = useState<'daily' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [monthlySummary, setMonthlySummary] = useState<AttendanceMonthlySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadDaily = async (dateStr: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ records: AttendanceRecord[] }>(`/api/attendance?date=${dateStr}`);
      setRecords(
        res.records.map((r) => ({
          ...r,
          status: r.status === 'Unmarked' ? 'Present' : r.status,
        }))
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load daily attendance.');
    } finally {
      setLoading(false);
    }
  };

  const loadMonthly = async (monthStr: string) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ summary: AttendanceMonthlySummary[] }>(`/api/attendance/monthly?month=${monthStr}`);
      setMonthlySummary(res.summary);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load monthly attendance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'daily') loadDaily(selectedDate);
    else loadMonthly(selectedMonth);
  }, [subTab, selectedDate, selectedMonth]);

  const setStudentStatus = (studentId: number, status: 'Present' | 'Absent' | 'On Leave') => {
    setRecords((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, status } : r)));
  };

  const setStudentRemarks = (studentId: number, remarks: string) => {
    setRecords((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, remarks } : r)));
  };

  const markAllPresent = () => {
    setRecords((prev) => prev.map((r) => ({ ...r, status: 'Present' })));
  };

  const saveDailyAttendance = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date: selectedDate,
          entries: records.map((r) => ({
            student_id: r.student_id,
            status: r.status === 'Unmarked' ? 'Present' : r.status,
            remarks: r.remarks,
          })),
        }),
      });
      setMessage(`Attendance saved for ${selectedDate}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {message && (
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="text-blue-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'daily' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Roll Call
          </button>
          <button
            type="button"
            onClick={() => setSubTab('monthly')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'monthly' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Report
          </button>
        </div>

        {subTab === 'daily' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-sm text-slate-800 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={markAllPresent}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span>Mark All Present</span>
            </button>
            <button
              type="button"
              disabled={saving || records.length === 0}
              onClick={saveDailyAttendance}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">Select Month:</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Content */}
      {subTab === 'daily' ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Attendance Status</th>
                  <th className="px-5 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-slate-400">Loading roll call...</td>
                  </tr>
                ) : (
                  records.map((rec) => (
                    <tr key={rec.student_id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{rec.student_name}</div>
                        <div className="text-xs text-slate-500 font-mono-num">{rec.student_code}</div>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums text-slate-700">
                        {rec.room_number ? `Room ${rec.room_number}` : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="inline-flex rounded-lg bg-slate-100 p-1 gap-1">
                          {(['Present', 'Absent', 'On Leave'] as const).map((statusOption) => {
                            const active = rec.status === statusOption;
                            const activeStyle =
                              statusOption === 'Present'
                                ? 'bg-emerald-600 text-white'
                                : statusOption === 'Absent'
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-600 text-white';
                            return (
                              <button
                                key={statusOption}
                                type="button"
                                onClick={() => setStudentStatus(rec.student_id, statusOption)}
                                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                  active ? activeStyle : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {statusOption}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <input
                          type="text"
                          value={rec.remarks}
                          onChange={(e) => setStudentRemarks(rec.student_id, e.target.value)}
                          placeholder="Optional note..."
                          className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Student ID</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3 text-right">Present</th>
                  <th className="px-4 py-3 text-right">Absent</th>
                  <th className="px-4 py-3 text-right">On Leave</th>
                  <th className="px-4 py-3 text-right">Total Marked</th>
                  <th className="px-5 py-3 text-right">Attendance Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-8 text-center text-slate-400">Loading monthly summary...</td>
                  </tr>
                ) : (
                  monthlySummary.map((row) => (
                    <tr key={row.student_id}>
                      <td className="px-5 py-3 font-mono-num text-xs text-slate-700">{row.student_code}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.student_name}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {row.room_number !== 'Unassigned' ? `Room ${row.room_number}` : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-semibold">{row.present_days}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-600 font-semibold">{row.absent_days}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">{row.leave_days}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">{row.total_marked}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-bold text-slate-900">{row.attendance_rate}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
