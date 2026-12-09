import { useEffect, useState, type FormEvent } from 'react';
import { Plus, CheckCircle2, Clock, Wrench, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Complaint, Student } from '../types';

export function ComplaintsView() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  // New Complaint Modal (Admin/Staff logging for a student)
  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    student_id: '',
    category: 'Electrical',
    priority: 'Medium' as 'Low' | 'Medium' | 'High',
    subject: '',
    description: '',
  });

  // Update Complaint Modal
  const [updateTarget, setUpdateTarget] = useState<Complaint | null>(null);
  const [nextStatus, setNextStatus] = useState<'Pending' | 'In Progress' | 'Resolved'>('In Progress');
  const [resolutionNotes, setResolutionNotes] = useState('');

  const loadComplaints = async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch<{ complaints: Complaint[] }>(`/api/complaints?status=${statusFilter}`),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
      ]);
      setComplaints(cRes.complaints);
      setStudents(sRes.students);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, [statusFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          ...newForm,
          student_id: Number(newForm.student_id),
        }),
      });
      setCreateOpen(false);
      setMessage('Complaint ticket created.');
      await loadComplaints();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to create ticket.');
    }
  };

  const openUpdate = (c: Complaint) => {
    setUpdateTarget(c);
    setNextStatus(c.status);
    setResolutionNotes(c.resolution_notes || '');
  };

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!updateTarget) return;
    try {
      await apiFetch(`/api/complaints/${updateTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          resolution_notes: resolutionNotes,
        }),
      });
      setUpdateTarget(null);
      setMessage(`Updated ticket ${updateTarget.ticket_code} to ${nextStatus}.`);
      await loadComplaints();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update complaint.');
    }
  };

  const pendingCount = complaints.filter((c) => c.status === 'Pending').length;
  const inProgressCount = complaints.filter((c) => c.status === 'In Progress').length;
  const resolvedCount = complaints.filter((c) => c.status === 'Resolved').length;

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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{pendingCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">In Progress</p>
          <p className="mt-1 text-2xl font-bold text-blue-600 tabular-nums">{inProgressCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Resolved Tickets</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{resolvedCount}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 w-fit">
          {(['all', 'Pending', 'In Progress', 'Resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? 'All Tickets' : st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setNewForm({
              student_id: students[0] ? String(students[0].id) : '',
              category: 'Electrical',
              priority: 'Medium',
              subject: '',
              description: '',
            });
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Log Complaint</span>
        </button>
      </div>

      {/* Complaints List */}
      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-slate-400 text-sm">Loading complaints...</div>
        ) : complaints.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No complaints match the selected filter.</div>
        ) : (
          complaints.map((c) => (
            <div key={c.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono-num font-semibold text-slate-700">{c.ticket_code}</span>
                  <span>·</span>
                  <span>{c.category}</span>
                  <span>·</span>
                  <span className={`font-semibold ${
                    c.priority === 'High' ? 'text-red-600' : c.priority === 'Medium' ? 'text-amber-700' : 'text-slate-600'
                  }`}>
                    {c.priority} Priority
                  </span>
                </div>
                <h4 className="text-base font-semibold text-slate-900">{c.subject}</h4>
                <p className="text-sm text-slate-600">{c.description}</p>
                <p className="text-xs text-slate-500">
                  Reported by <span className="font-medium text-slate-800">{c.student_name}</span> ({c.student_code})
                  {c.room_number ? ` · Room ${c.room_number}` : ''} · {c.created_at.slice(0, 10)}
                </p>
                {c.resolution_notes && (
                  <p className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700">
                    <span className="font-semibold">Resolution Notes:</span> {c.resolution_notes}
                  </p>
                )}
              </div>

              <div className="flex md:flex-col items-center md:items-end justify-between gap-3 shrink-0">
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  c.status === 'Resolved' ? 'text-emerald-700' : c.status === 'In Progress' ? 'text-blue-600' : 'text-amber-700'
                }`}>
                  {c.status === 'Resolved' ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : c.status === 'In Progress' ? (
                    <Wrench className="h-4 w-4" />
                  ) : (
                    <Clock className="h-4 w-4" />
                  )}
                  {c.status}
                </span>

                <button
                  type="button"
                  onClick={() => openUpdate(c)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Update Status
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Log Student Complaint</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student *</label>
                <select
                  required
                  value={newForm.student_id}
                  onChange={(e) => setNewForm({ ...newForm, student_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.student_code})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={newForm.category}
                    onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>Electrical</option>
                    <option>Plumbing</option>
                    <option>Internet / Wi-Fi</option>
                    <option>Housekeeping</option>
                    <option>Mess / Dining</option>
                    <option>Security</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={newForm.priority}
                    onChange={(e) => setNewForm({ ...newForm, priority: e.target.value as 'Low' | 'Medium' | 'High' })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={newForm.subject}
                  onChange={(e) => setNewForm({ ...newForm, subject: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
                <textarea
                  rows={3}
                  required
                  value={newForm.description}
                  onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer">
                  Create Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Status Modal */}
      {updateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Update {updateTarget.ticket_code}</h3>
              <button type="button" onClick={() => setUpdateTarget(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ticket Status</label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as 'Pending' | 'In Progress' | 'Resolved')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Resolution / Action Notes</label>
                <textarea
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Describe action taken or technician assignment..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setUpdateTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer">
                  Save Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
