import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Users, BedDouble, CreditCard, Clock, CalendarCheck, MessageSquareWarning } from 'lucide-react';
import { apiFetch, downloadAuthorizedFile } from '../api';
import type { ReportType } from '../types';

interface ReportPreview {
  title: string;
  subtitle: string;
  columns: Array<{ header: string; key: string }>;
  rows: Array<Record<string, string | number>>;
}

const REPORT_TYPES: Array<{ id: ReportType; label: string; desc: string; icon: typeof Users; usesMonth?: boolean }> = [
  { id: 'students', label: 'Student Details', desc: 'Complete roster with guardian contacts and room info', icon: Users },
  { id: 'rooms', label: 'Room Occupancy', desc: 'Bed capacity, occupied counts, and floor availability', icon: BedDouble },
  { id: 'fees', label: 'Fee Collection', desc: 'Monthly fee invoices, receipts, and collected totals', icon: CreditCard, usesMonth: true },
  { id: 'pending_fees', label: 'Pending Payments', desc: 'All unpaid and partially settled fee balances', icon: Clock },
  { id: 'attendance', label: 'Attendance', desc: 'Monthly student attendance rates and absence counts', icon: CalendarCheck, usesMonth: true },
  { id: 'complaints', label: 'Complaints', desc: 'Maintenance tickets, priority levels, and resolution log', icon: MessageSquareWarning },
];

export function ReportsView() {
  const [selectedType, setSelectedType] = useState<ReportType>('students');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<ReportPreview>(`/api/reports/${selectedType}/preview?month=${month}`)
      .then((res) => {
        setPreview(res);
        setExportError(null);
      })
      .catch((err) => setExportError(err instanceof Error ? err.message : 'Failed to load report.'))
      .finally(() => setLoading(false));
  }, [selectedType, month]);

  const activeMeta = REPORT_TYPES.find((r) => r.id === selectedType)!;

  const handleDownload = async (format: 'excel' | 'pdf') => {
    setExportError(null);
    const ext = format === 'excel' ? 'xlsx' : 'pdf';
    try {
      await downloadAuthorizedFile(
        `/api/reports/${selectedType}/${format}?month=${month}`,
        `hostel_${selectedType}_report.${ext}`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Report Type Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {REPORT_TYPES.map((rep) => {
          const Icon = rep.icon;
          const active = selectedType === rep.id;
          return (
            <button
              key={rep.id}
              type="button"
              onClick={() => setSelectedType(rep.id)}
              className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                active
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className={`text-sm font-semibold ${active ? 'text-blue-700' : 'text-slate-900'}`}>
                  {rep.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{rep.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Export Bar & Preview */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 p-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{preview?.title || activeMeta.label}</h3>
            <p className="text-xs text-slate-500">{preview?.subtitle || activeMeta.desc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeMeta.usesMonth && (
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
              />
            )}
            <button
              type="button"
              onClick={() => handleDownload('excel')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownload('pdf')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {exportError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                {preview?.columns.map((col) => (
                  <th key={col.key} className="px-4 py-3 whitespace-nowrap">{col.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">Loading report preview...</td>
                </tr>
              ) : !preview || preview.rows.length === 0 ? (
                <tr>
                  <td colSpan={preview?.columns.length || 6} className="px-5 py-8 text-center text-slate-500">
                    No records found for this report.
                  </td>
                </tr>
              ) : (
                preview.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {preview.columns.map((col) => (
                      <td key={col.key} className="px-4 py-3 text-slate-700 tabular-nums whitespace-nowrap">
                        {String(row[col.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
