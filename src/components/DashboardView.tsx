import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  BedDouble,
  DoorOpen,
  DoorClosed,
  DollarSign,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { DashboardData } from '../types';
import { ChartCanvas } from './ChartCanvas';
import type { NavTab } from './Layout';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const feeChartConfig = useMemo(() => {
    const labels = data?.monthlyFeeChart.map((m) => m.month) ?? [];
    return {
      type: 'bar' as const,
      data: {
        labels,
        datasets: [
          {
            label: 'Collected ($)',
            data: data?.monthlyFeeChart.map((m) => m.collected) ?? [],
            backgroundColor: '#2563eb',
            borderRadius: 6,
            barPercentage: 0.6,
          },
          {
            label: 'Pending ($)',
            data: data?.monthlyFeeChart.map((m) => m.pending) ?? [],
            backgroundColor: '#cbd5e1',
            borderRadius: 6,
            barPercentage: 0.6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' as const, labels: { boxWidth: 12, color: '#475569' } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748b' } },
          y: {
            beginAtZero: true,
            grid: { color: '#f1f5f9' },
            ticks: { color: '#64748b' },
          },
        },
      },
    };
  }, [data]);

  const occupancyChartConfig = useMemo(() => {
    const occupied = data?.kpis.occupiedBeds ?? 0;
    const available = data?.kpis.availableBeds ?? 0;
    return {
      type: 'doughnut' as const,
      data: {
        labels: ['Occupied Beds', 'Available Beds'],
        datasets: [
          {
            data: [occupied, available],
            backgroundColor: ['#2563eb', '#e2e8f0'],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { position: 'bottom' as const, labels: { boxWidth: 12, color: '#475569' } },
        },
      },
    };
  }, [data]);

  const studentStatsConfig = useMemo(() => {
    const labels = data?.studentByCourse.map((c) => c.course) ?? [];
    return {
      type: 'bar' as const,
      data: {
        labels,
        datasets: [
          {
            label: 'Active Students',
            data: data?.studentByCourse.map((c) => c.count) ?? [],
            backgroundColor: '#3b82f6',
            borderRadius: 6,
            barPercentage: 0.55,
          },
        ],
      },
      options: {
        indexAxis: 'y' as const,
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { stepSize: 1, color: '#64748b' }, grid: { color: '#f1f5f9' } },
          y: { grid: { display: false }, ticks: { color: '#334155' } },
        },
      },
    };
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
          <div className="h-80 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const { kpis } = data;
  const kpiCards = [
    {
      label: 'Total Students',
      value: String(kpis.totalStudents),
      sub: `${kpis.todayPresentCount} present today`,
      icon: Users,
      onClick: () => onNavigate('students'),
    },
    {
      label: 'Total Rooms',
      value: String(kpis.totalRooms),
      sub: `${kpis.totalBeds} active hostel beds`,
      icon: BedDouble,
      onClick: () => onNavigate('rooms'),
    },
    {
      label: 'Available Rooms',
      value: String(kpis.availableRooms),
      sub: `${kpis.availableBeds} open beds ready`,
      icon: DoorOpen,
      onClick: () => onNavigate('rooms'),
    },
    {
      label: 'Occupied Rooms',
      value: String(kpis.occupiedRooms),
      sub: `${kpis.occupiedBeds} beds assigned`,
      icon: DoorClosed,
      onClick: () => onNavigate('rooms'),
    },
    {
      label: 'Total Monthly Fees',
      value: `$${kpis.monthlyCollectedFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `of $${kpis.monthlyExpectedFees.toLocaleString('en-US', { minimumFractionDigits: 0 })} billed this month`,
      icon: DollarSign,
      onClick: () => onNavigate('fees'),
    },
    {
      label: 'Pending Fees',
      value: `$${kpis.pendingFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${kpis.pendingComplaints} open complaints`,
      icon: Clock,
      onClick: () => onNavigate('fees'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-blue-300 transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                    {card.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">{card.sub}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-50 border border-slate-200 text-blue-600 shrink-0">
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Monthly Fee Collection</h3>
              <p className="text-xs text-slate-500">Collected payments vs outstanding balances</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap cursor-pointer"
            >
              View Ledger
            </button>
          </div>
          <ChartCanvas config={feeChartConfig} heightClass="h-64" ariaLabel="Monthly fee collection chart" />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Room Occupancy</h3>
              <p className="text-xs text-slate-500">Active bed utilization</p>
            </div>
            <span className="text-xs font-semibold text-slate-700 tabular-nums">
              {kpis.totalBeds > 0 ? Math.round((kpis.occupiedBeds / kpis.totalBeds) * 100) : 0}% Full
            </span>
          </div>
          <ChartCanvas config={occupancyChartConfig} heightClass="h-64" ariaLabel="Room occupancy doughnut chart" />
        </div>
      </div>

      {/* Student Statistics + Floor Occupancy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Student Statistics by Program</h3>
            <p className="text-xs text-slate-500">Enrolled active residents across academic courses</p>
          </div>
          <ChartCanvas config={studentStatsConfig} heightClass="h-56" ariaLabel="Student distribution by course" />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900">Floor-Wise Bed Availability</h3>
            <p className="text-xs text-slate-500">Live occupied vs available bed capacity per floor</p>
          </div>
          <div className="space-y-4 pt-2">
            {data.roomOccupancyByFloor.map((fl) => {
              const total = fl.occupied + fl.available;
              const pct = total > 0 ? Math.round((fl.occupied / total) * 100) : 0;
              return (
                <div key={fl.floor} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{fl.floor}</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {fl.occupied} occupied · {fl.available} available ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Registrations & Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Student Registrations</h3>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              All Students
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Course</th>
                  <th className="px-4 py-2.5">Room</th>
                  <th className="px-5 py-2.5 text-right">Admission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentRegistrations.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{st.full_name}</div>
                      <div className="text-xs text-slate-500 font-mono-num">{st.student_code}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{st.course}</td>
                    <td className="px-4 py-3 text-slate-700 tabular-nums">
                      {st.room_number ? `Room ${st.room_number}` : 'Unassigned'}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-500 tabular-nums">{st.admission_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Fee Payments</h3>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              All Payments
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentPayments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{pay.student_name}</div>
                      <div className="text-xs text-slate-500 font-mono-num">{pay.receipt_number}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums">{pay.billing_month}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                        pay.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                      }`}>
                        {pay.status === 'Paid' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {pay.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      ${pay.amount_paid.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
