import { useEffect, useState, type FormEvent } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { Room, Student, UserRole } from '../types';

interface StudentsViewProps {
  userRole: UserRole;
}

interface StudentProfileDetail {
  student: Student;
  fees: Array<{ id: number; billing_month: string; amount_due: number; amount_paid: number; status: string }>;
  attendanceSummary: { present_days: number | null; absent_days: number | null; leave_days: number | null; total_days: number };
  complaints: Array<{ id: number; ticket_code: string; subject: string; status: string }>;
}

const EMPTY_FORM = {
  full_name: '',
  email: '',
  phone: '',
  gender: 'Male',
  course: '',
  year_of_study: '1st Year',
  guardian_name: '',
  guardian_phone: '',
  guardian_relation: 'Father',
  address: '',
  admission_date: new Date().toISOString().slice(0, 10),
  room_id: '',
  status: 'Active' as 'Active' | 'Checked Out',
  portal_password: '',
};

export function StudentsView({ userRole }: StudentsViewProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roomFilter, setRoomFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [profileDetail, setProfileDetail] = useState<StudentProfileDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ search, status: statusFilter, room: roomFilter });
      const [stRes, rmRes] = await Promise.all([
        apiFetch<{ students: Student[] }>(`/api/students?${qs.toString()}`),
        apiFetch<{ rooms: Room[] }>('/api/rooms'),
      ]);
      setStudents(stRes.students);
      setRooms(rmRes.rooms);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, roomFilter]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const openAddModal = () => {
    setEditingStudent(null);
    setForm({ ...EMPTY_FORM, admission_date: new Date().toISOString().slice(0, 10) });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setForm({
      full_name: student.full_name,
      email: student.email,
      phone: student.phone,
      gender: student.gender,
      course: student.course,
      year_of_study: student.year_of_study,
      guardian_name: student.guardian_name,
      guardian_phone: student.guardian_phone,
      guardian_relation: student.guardian_relation,
      address: student.address,
      admission_date: student.admission_date,
      room_id: student.room_id ? String(student.room_id) : '',
      status: student.status,
      portal_password: '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingStudent) {
        await apiFetch(`/api/students/${editingStudent.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setActionMessage(`Updated student record for ${form.full_name}.`);
      } else {
        const res = await apiFetch<{ id: number; student_code: string }>('/api/students', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            room_id: form.room_id ? Number(form.room_id) : null,
          }),
        });
        setActionMessage(`Registered ${form.full_name} (${res.student_code}).`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save student.');
    } finally {
      setSaving(false);
    }
  };

  const openProfile = async (studentId: number) => {
    try {
      const detail = await apiFetch<StudentProfileDetail>(`/api/students/${studentId}`);
      setProfileDetail(detail);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to fetch profile.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      setActionMessage(`Deleted student record ${deleteTarget.student_code}.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to delete student.');
      setDeleteTarget(null);
    }
  };

  const availableRooms = rooms.filter((r) => r.status === 'Active' && r.available_beds > 0);

  return (
    <div className="space-y-5">
      {actionMessage && (
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          <span>{actionMessage}</span>
          <button type="button" onClick={() => setActionMessage(null)} className="text-blue-600 hover:text-blue-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, email, phone, or course..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Checked Out">Checked Out</option>
          </select>
          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Allocations</option>
            <option value="assigned">Room Assigned</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <button
            type="submit"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            Search
          </button>
        </form>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Student</span>
        </button>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Student ID</th>
                <th className="px-4 py-3">Name & Contact</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Guardian</th>
                <th className="px-4 py-3">Room</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                    Loading student records...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No students match your current search or filters.
                  </td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono-num text-xs font-medium text-slate-700 whitespace-nowrap">
                      {st.student_code}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{st.full_name}</div>
                      <div className="text-xs text-slate-500">{st.phone} · {st.email}</div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <div>{st.course}</div>
                      <div className="text-xs text-slate-500">{st.year_of_study}</div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      <div>{st.guardian_name}</div>
                      <div className="text-xs text-slate-500">{st.guardian_phone}</div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-800 whitespace-nowrap">
                      {st.room_number ? `Room ${st.room_number}` : <span className="text-slate-400">Unassigned</span>}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                        st.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                      }`}>
                        {st.status === 'Active' ? <UserCheck className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                        {st.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openProfile(st.id)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          title="View profile"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(st)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                          title="Edit student"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {userRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(st)}
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            title="Delete student"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingStudent ? `Edit Student (${editingStudent.student_code})` : 'Register New Student'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contact Number *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Course / Program *</label>
                  <input
                    type="text"
                    required
                    value={form.course}
                    onChange={(e) => setForm({ ...form, course: e.target.value })}
                    placeholder="e.g. Computer Science"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Year of Study</label>
                  <select
                    value={form.year_of_study}
                    onChange={(e) => setForm({ ...form, year_of_study: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>1st Year</option>
                    <option>2nd Year</option>
                    <option>3rd Year</option>
                    <option>4th Year</option>
                    <option>Postgraduate</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name *</label>
                  <input
                    type="text"
                    required
                    value={form.guardian_name}
                    onChange={(e) => setForm({ ...form, guardian_name: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone *</label>
                  <input
                    type="text"
                    required
                    value={form.guardian_phone}
                    onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Relation</label>
                  <select
                    value={form.guardian_relation}
                    onChange={(e) => setForm({ ...form, guardian_relation: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>Father</option>
                    <option>Mother</option>
                    <option>Legal Guardian</option>
                    <option>Sibling</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date *</label>
                  <input
                    type="date"
                    required
                    value={form.admission_date}
                    onChange={(e) => setForm({ ...form, admission_date: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {!editingStudent ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Initial Room Allocation</label>
                      <select
                        value={form.room_id}
                        onChange={(e) => setForm({ ...form, room_id: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      >
                        <option value="">Assign Later</option>
                        {availableRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Room {r.room_number} (Floor {r.floor_number} · {r.available_beds} beds free · ${r.monthly_fee}/mo)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Student Portal Password (optional)
                      </label>
                      <input
                        type="password"
                        minLength={6}
                        placeholder="Min 6 chars to enable login"
                        value={form.portal_password}
                        onChange={(e) => setForm({ ...form, portal_password: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Residency Status</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as 'Active' | 'Checked Out' })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    >
                      <option value="Active">Active</option>
                      <option value="Checked Out">Checked Out (Releases Room)</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Permanent Address *</label>
                <textarea
                  rows={2}
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Modal */}
      {profileDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{profileDetail.student.full_name}</h3>
                <p className="text-xs text-slate-500 font-mono-num">
                  {profileDetail.student.student_code} · {profileDetail.student.course} ({profileDetail.student.year_of_study})
                </p>
              </div>
              <button type="button" onClick={() => setProfileDetail(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm mb-6">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">Contact & Residency</p>
                <p><span className="text-slate-500">Email:</span> {profileDetail.student.email}</p>
                <p><span className="text-slate-500">Phone:</span> {profileDetail.student.phone}</p>
                <p><span className="text-slate-500">Room:</span> {profileDetail.student.room_number ? `Room ${profileDetail.student.room_number} (Floor ${profileDetail.student.floor_number})` : 'Unassigned'}</p>
                <p><span className="text-slate-500">Admitted:</span> {profileDetail.student.admission_date}</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">Guardian & Address</p>
                <p><span className="text-slate-500">Guardian:</span> {profileDetail.student.guardian_name} ({profileDetail.student.guardian_relation})</p>
                <p><span className="text-slate-500">Guardian Phone:</span> {profileDetail.student.guardian_phone}</p>
                <p><span className="text-slate-500">Address:</span> {profileDetail.student.address}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-6 text-center">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Days Present</p>
                <p className="text-lg font-bold text-emerald-700 tabular-nums">{profileDetail.attendanceSummary.present_days ?? 0}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Days Absent</p>
                <p className="text-lg font-bold text-red-600 tabular-nums">{profileDetail.attendanceSummary.absent_days ?? 0}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Logged Tickets</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums">{profileDetail.complaints.length}</p>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-900 mb-2">Recent Fee Ledger</h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Month</th>
                      <th className="px-3 py-2 text-right">Due</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profileDetail.fees.slice(0, 5).map((f) => (
                      <tr key={f.id}>
                        <td className="px-3 py-2 tabular-nums">{f.billing_month}</td>
                        <td className="px-3 py-2 text-right tabular-nums">${f.amount_due.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">${f.amount_paid.toFixed(2)}</td>
                        <td className="px-3 py-2 font-medium">{f.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Delete Student Record</h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to permanently remove <span className="font-semibold text-slate-900">{deleteTarget.full_name}</span> ({deleteTarget.student_code})? This will also free their assigned bed and delete related fee and attendance logs.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
