import { useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  Search,
  Download,
  Receipt,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  FilePlus2,
} from 'lucide-react';
import { apiFetch, downloadAuthorizedFile } from '../api';
import type { FeeRecord, Student } from '../types';

export function FeesView() {
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthFilter, setMonthFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const [genMonth, setGenMonth] = useState(new Date().toISOString().slice(0, 7));

  // Manual fee / payment modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newFee, setNewFee] = useState({
    student_id: '',
    billing_month: new Date().toISOString().slice(0, 7),
    amount_due: 450,
    amount_paid: 450,
    payment_method: 'Bank Transfer',
    payment_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // Record payment on existing invoice
  const [payTarget, setPayTarget] = useState<FeeRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState('');

  // Receipt preview modal
  const [receiptFee, setReceiptFee] = useState<FeeRecord | null>(null);

  const loadFees = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        month: monthFilter,
        status: statusFilter,
        search,
      });
      const [feeRes, stRes] = await Promise.all([
        apiFetch<{ fees: FeeRecord[] }>(`/api/fees?${qs.toString()}`),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
      ]);
      setFees(feeRes.fees);
      setStudents(stRes.students);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load fees.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFees();
  }, [monthFilter, statusFilter]);

  const handleGenerateMonthly = async () => {
    try {
      const res = await apiFetch<{ createdCount: number }>('/api/fees/generate-monthly', {
        method: 'POST',
        body: JSON.stringify({ billing_month: genMonth }),
      });
      setMessage(
        res.createdCount > 0
          ? `Generated ${res.createdCount} monthly fee invoice(s) for ${genMonth}.`
          : `All active students already have invoices for ${genMonth}.`
      );
      await loadFees();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to generate invoices.');
    }
  };

  const handleCreateFee = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/fees', {
        method: 'POST',
        body: JSON.stringify({
          ...newFee,
          student_id: Number(newFee.student_id),
        }),
      });
      setCreateOpen(false);
      setMessage('Fee invoice recorded.');
      await loadFees();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to record fee.');
    }
  };

  const openPayModal = (fee: FeeRecord) => {
    setPayTarget(fee);
    setPayAmount(String(fee.balance));
    setPayMethod('Bank Transfer');
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayNotes(fee.notes || '');
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      await apiFetch(`/api/fees/${payTarget.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          payment_amount: Number(payAmount),
          payment_method: payMethod,
          payment_date: payDate,
          notes: payNotes,
        }),
      });
      setPayTarget(null);
      setMessage(`Payment recorded for ${payTarget.student_name}.`);
      await loadFees();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to record payment.');
    }
  };

  const months = Array.from(new Set(fees.map((f) => f.billing_month))).sort().reverse();
  const totalBilled = fees.reduce((s, f) => s + f.amount_due, 0);
  const totalCollected = fees.reduce((s, f) => s + f.amount_paid, 0);
  const totalPending = fees.reduce((s, f) => s + f.balance, 0);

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

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Filtered Total Billed</p>
          <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">${totalBilled.toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Filtered Collected</p>
          <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">${totalCollected.toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Filtered Pending Balance</p>
          <p className="mt-1 text-xl font-bold text-blue-600 tabular-nums">${totalPending.toFixed(2)}</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadFees()}
              placeholder="Search student or receipt..."
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Pending">Pending</option>
          </select>
          <button
            type="button"
            onClick={loadFees}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Filter
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <input
              type="month"
              value={genMonth}
              onChange={(e) => setGenMonth(e.target.value)}
              className="bg-transparent px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleGenerateMonthly}
              className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-blue-600" />
              <span>Generate Monthly Invoices</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const firstSt = students[0];
              setNewFee({
                student_id: firstSt ? String(firstSt.id) : '',
                billing_month: new Date().toISOString().slice(0, 7),
                amount_due: firstSt?.room_monthly_fee ?? 450,
                amount_paid: firstSt?.room_monthly_fee ?? 450,
                payment_method: 'Bank Transfer',
                payment_date: new Date().toISOString().slice(0, 10),
                notes: '',
              });
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Fee Record</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Receipt #</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Month</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-400">Loading fee ledger...</td>
                </tr>
              ) : fees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">No fee records found.</td>
                </tr>
              ) : (
                fees.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono-num text-xs text-slate-700 whitespace-nowrap">{f.receipt_number}</td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{f.student_name}</div>
                      <div className="text-xs text-slate-500">
                        {f.student_code} {f.room_number ? `· Room ${f.room_number}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums text-slate-700">{f.billing_month}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-700">${f.amount_due.toFixed(2)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-900">${f.amount_paid.toFixed(2)}</td>
                    <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900">${f.balance.toFixed(2)}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        f.status === 'Paid' ? 'text-emerald-700' : f.status === 'Partial' ? 'text-amber-700' : 'text-red-600'
                      }`}>
                        {f.status === 'Paid' ? <CheckCircle2 className="h-3.5 w-3.5" /> : f.status === 'Partial' ? <AlertTriangle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        {f.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {f.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(f)}
                            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                          >
                            Record Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptFee(f)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="View Receipt"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadAuthorizedFile(`/api/fees/${f.id}/receipt/pdf`, `${f.receipt_number}.pdf`)}
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Download PDF Receipt"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Record Fee Payment</h3>
              <button type="button" onClick={() => setPayTarget(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-slate-600">
              <span className="font-semibold text-slate-900">{payTarget.student_name}</span> ({payTarget.billing_month}) · Outstanding Balance:{' '}
              <span className="font-bold text-blue-600 tabular-nums">${payTarget.balance.toFixed(2)}</span>
            </p>
            <form onSubmit={handleRecordPayment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Amount ($) *</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  max={payTarget.balance}
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option>Bank Transfer</option>
                  <option>Card</option>
                  <option>Online Portal</option>
                  <option>UPI / Instant</option>
                  <option>Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Fee Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Create Fee Record</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateFee} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student *</label>
                <select
                  required
                  value={newFee.student_id}
                  onChange={(e) => {
                    const st = students.find((s) => String(s.id) === e.target.value);
                    const feeVal = st?.room_monthly_fee ?? 450;
                    setNewFee({ ...newFee, student_id: e.target.value, amount_due: feeVal, amount_paid: feeVal });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name} ({s.student_code})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Billing Month *</label>
                  <input
                    type="month"
                    required
                    value={newFee.billing_month}
                    onChange={(e) => setNewFee({ ...newFee, billing_month: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount Due ($)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newFee.amount_due}
                    onChange={(e) => setNewFee({ ...newFee, amount_due: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount Paid ($)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newFee.amount_paid}
                    onChange={(e) => setNewFee({ ...newFee, amount_paid: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
                  <select
                    value={newFee.payment_method}
                    onChange={(e) => setNewFee({ ...newFee, payment_method: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>Bank Transfer</option>
                    <option>Card</option>
                    <option>Online Portal</option>
                    <option>Cash</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer">
                  Save Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {receiptFee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-blue-600">HavenDesk Hostel Administration</p>
                <h3 className="text-lg font-bold text-slate-900">Payment Receipt</h3>
              </div>
              <button type="button" onClick={() => setReceiptFee(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Receipt Number</span>
                <span className="font-mono-num font-semibold text-slate-900">{receiptFee.receipt_number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Student</span>
                <span className="font-medium text-slate-900">{receiptFee.student_name} ({receiptFee.student_code})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Billing Month</span>
                <span className="tabular-nums text-slate-900">{receiptFee.billing_month}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-3">
                <span className="text-slate-500">Total Fee Due</span>
                <span className="tabular-nums text-slate-900">${receiptFee.amount_due.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paid</span>
                <span className="font-semibold tabular-nums text-emerald-700">${receiptFee.amount_paid.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Remaining Balance</span>
                <span className="font-semibold tabular-nums text-slate-900">${receiptFee.balance.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-3">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold text-slate-900">{receiptFee.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method & Date</span>
                <span className="text-slate-700">{receiptFee.payment_method} · {receiptFee.payment_date || 'Pending'}</span>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setReceiptFee(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => downloadAuthorizedFile(`/api/fees/${receiptFee.id}/receipt/pdf`, `${receiptFee.receipt_number}.pdf`)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download PDF Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
