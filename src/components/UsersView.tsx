import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus, X, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import type { Student, UserRole } from '../types';

interface UserItem {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  student_code: string | null;
  created_at: string;
}

export function UsersView() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({
    username: '',
    email: '',
    full_name: '',
    role: 'staff' as UserRole,
    password: '',
    student_id: '',
  });

  const loadData = async () => {
    const [uRes, sRes] = await Promise.all([
      apiFetch<{ users: UserItem[] }>('/api/users'),
      apiFetch<{ students: Student[] }>('/api/students?status=Active'),
    ]);
    setUsers(uRes.users);
    setStudents(sRes.students);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          student_id: form.role === 'student' && form.student_id ? Number(form.student_id) : null,
        }),
      });
      setModalOpen(false);
      setForm({ username: '', email: '', full_name: '', role: 'staff', password: '', student_id: '' });
      setMessage('Portal account created successfully.');
      await loadData();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to create user.');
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

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Role-Based Portal Accounts</h3>
          <p className="text-xs text-slate-500">Manage Admin, Staff, and Student login accounts</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          <UserPlus className="h-4 w-4" />
          <span>Add Account</span>
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Full Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-5 py-3">Linked Student</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 font-medium text-slate-900">{u.full_name}</td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3 font-mono-num text-xs text-slate-600">{u.username}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 capitalize">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {u.role}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono-num text-xs text-slate-500">{u.student_code || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Create Portal Account</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role *</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="staff">Staff / Warden</option>
                  <option value="student">Student</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              {form.role === 'student' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Link Student Record</label>
                  <select
                    required
                    value={form.student_id}
                    onChange={(e) => {
                      const st = students.find((s) => String(s.id) === e.target.value);
                      setForm({
                        ...form,
                        student_id: e.target.value,
                        full_name: st?.full_name || form.full_name,
                        email: st?.email || form.email,
                        username: st?.student_code.toLowerCase() || form.username,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Select student...</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>{s.full_name} ({s.student_code})</option>
                    ))}
                  </select>
                </div>
              )}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 6 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer">
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
