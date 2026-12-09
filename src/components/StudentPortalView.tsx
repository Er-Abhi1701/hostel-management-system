import { useEffect, useState, type FormEvent } from 'react';
import {
  BedDouble,
  CreditCard,
  CalendarCheck,
  MessageSquareWarning,
  Download,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import { apiFetch, downloadAuthorizedFile } from '../api';
import type { Complaint, FeeRecord, Student } from '../types';
import type { NavTab } from './Layout';

interface StudentPortalPayload {
  student: Student & { wing?: string; room_type?: string; amenities?: string };
  fees: FeeRecord[];
  attendance: Array<{ id: number; attendance_date: string; status: string; remarks: string }>;
  complaints: Complaint[];
}

interface StudentPortalViewProps {
  activeTab: NavTab;
}

export function StudentPortalView({ activeTab }: StudentPortalViewProps) {
  const [data, setData] = useState<StudentPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Complaint Form
  const [category, setCategory] = useState('Internet / Wi-Fi');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadPortal = () => {
    setLoading(true);
    apiFetch<StudentPortalPayload>('/api/student-portal/overview')
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load student portal.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPortal();
  }, []);

  const handleSubmitComplaint = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({ category, priority, subject, description }),
      });
      setSubject('');
      setDescription('');
      setFeedback('Complaint submitted successfully. Hostel staff will review it shortly.');
      loadPortal();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error || 'Student record not found.'}
      </div>
    );
  }

  const { student, fees, attendance, complaints } = data;
  const totalPending = fees.reduce((sum, f) => sum + (f.amount_due - f.amount_paid), 0);
  const presentCount = attendance.filter((a) => a.status === 'Present').length;
  const attendancePct = attendance.length > 0 ? Math.round((presentCount / attendance.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {(activeTab === 'dashboard' || activeTab === 'fees') && activeTab === 'dashboard' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Allocated Room</span>
                <BedDouble className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {student.room_number ? `Room ${student.room_number}` : 'Unassigned'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {student.floor_number ? `Floor ${student.floor_number} · ${student.wing || 'Hostel'}` : 'Contact warden'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Pending Fee Balance</span>
                <CreditCard className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                ${totalPending.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Monthly rent: ${student.room_monthly_fee ?? 0}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Attendance Rate</span>
                <CalendarCheck className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {attendancePct}%
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {presentCount} of {attendance.length} recent days present
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Active Complaints</span>
                <MessageSquareWarning className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {complaints.filter((c) => c.status !== 'Resolved').length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {complaints.length} total tickets filed
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-4">My Student Profile</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Student ID</p>
                <p className="font-medium text-slate-900 font-mono-num mt-0.5">{student.student_code}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Course & Year</p>
                <p className="font-medium text-slate-900 mt-0.5">{student.course} · {student.year_of_study}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Guardian Contact</p>
                <p className="font-medium text-slate-900 mt-0.5">{student.guardian_name} ({student.guardian_phone})</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Room Amenities</p>
                <p className="font-medium text-slate-900 mt-0.5">{student.amenities || 'Standard Furnishings'}</p>
              </div>
            </div>
          </div>
        </>
      )}

      {(activeTab === 'dashboard' || activeTab === 'fees') && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900">My Fee Statements & Receipts</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Receipt #</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3 text-right">Due</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fees.map((f) => (
                  <tr key={f.id}>
                    <td className="px-5 py-3 font-mono-num text-xs text-slate-700">{f.receipt_number}</td>
                    <td className="px-4 py-3 tabular-nums">{f.billing_month}</td>
                    <td className="px-4 py-3 text-right tabular-nums">${f.amount_due.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">${f.amount_paid.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">${f.balance.toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                        f.status === 'Paid' ? 'text-emerald-700' : f.status === 'Partial' ? 'text-amber-700' : 'text-red-600'
                      }`}>
                        {f.status === 'Paid' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        {f.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => downloadAuthorizedFile(`/api/fees/${f.id}/receipt/pdf`, `${f.receipt_number}.pdf`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'attendance' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">My Recent Attendance</h3>
            <span className="text-xs font-semibold text-slate-600 tabular-nums">{attendancePct}% Present</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 tabular-nums font-medium text-slate-800">{a.attendance_date}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                        a.status === 'Present' ? 'text-emerald-700' : a.status === 'On Leave' ? 'text-amber-700' : 'text-red-600'
                      }`}>
                        {a.status === 'Present' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {a.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-500">{a.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(activeTab === 'dashboard' || activeTab === 'complaints') && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-base font-semibold text-slate-900 mb-4">Submit New Complaint</h3>
            {feedback && (
              <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-700">
                {feedback}
              </div>
            )}
            <form onSubmit={handleSubmitComplaint} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option>Internet / Wi-Fi</option>
                  <option>Electrical</option>
                  <option>Plumbing</option>
                  <option>Housekeeping</option>
                  <option>Mess / Dining</option>
                  <option>Security</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'Low' | 'Medium' | 'High')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of the issue"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide room details and issue description"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{submitting ? 'Submitting...' : 'Submit Complaint'}</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">My Complaint History</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {complaints.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No complaints submitted yet.</p>
              ) : (
                complaints.map((c) => (
                  <div key={c.id} className="p-5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{c.subject}</span>
                      <span className={`text-xs font-semibold ${
                        c.status === 'Resolved' ? 'text-emerald-700' : c.status === 'In Progress' ? 'text-blue-600' : 'text-amber-700'
                      }`}>
                        {c.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono-num">{c.ticket_code}</span> · {c.category} · Priority: {c.priority}
                    </p>
                    <p className="text-sm text-slate-700">{c.description}</p>
                    {c.resolution_notes && (
                      <p className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Staff Note:</span> {c.resolution_notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
