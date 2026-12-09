export type UserRole = 'admin' | 'staff' | 'student';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  student_id: number | null;
}

export interface Room {
  id: number;
  room_number: string;
  floor_number: number;
  wing: string;
  room_type: string;
  capacity: number;
  monthly_fee: number;
  status: 'Active' | 'Maintenance';
  amenities: string;
  occupied_beds: number;
  available_beds: number;
  availability_status: 'Available' | 'Partially Occupied' | 'Full' | 'Maintenance';
  occupants?: Array<{
    id: number;
    student_code: string;
    full_name: string;
    course: string;
    phone: string;
  }>;
}

export interface Student {
  id: number;
  student_code: string;
  full_name: string;
  email: string;
  phone: string;
  gender: string;
  course: string;
  year_of_study: string;
  guardian_name: string;
  guardian_phone: string;
  guardian_relation: string;
  address: string;
  admission_date: string;
  room_id: number | null;
  room_number: string | null;
  floor_number: number | null;
  room_monthly_fee: number | null;
  status: 'Active' | 'Checked Out';
  created_at: string;
}

export interface FeeRecord {
  id: number;
  receipt_number: string;
  student_id: number;
  student_code: string;
  student_name: string;
  room_number: string | null;
  billing_month: string;
  amount_due: number;
  amount_paid: number;
  balance: number;
  status: 'Paid' | 'Partial' | 'Pending';
  payment_method: string;
  payment_date: string | null;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export interface AttendanceRecord {
  id?: number;
  student_id: number;
  student_code: string;
  student_name: string;
  room_number: string | null;
  attendance_date: string;
  status: 'Present' | 'Absent' | 'On Leave' | 'Unmarked';
  remarks: string;
  marked_by?: string;
}

export interface AttendanceMonthlySummary {
  student_id: number;
  student_code: string;
  student_name: string;
  room_number: string | null;
  present_days: number;
  absent_days: number;
  leave_days: number;
  total_marked: number;
  attendance_rate: number;
}

export interface Complaint {
  id: number;
  ticket_code: string;
  student_id: number;
  student_code: string;
  student_name: string;
  room_number: string | null;
  category: string;
  priority: 'Low' | 'Medium' | 'High';
  subject: string;
  description: string;
  status: 'Pending' | 'In Progress' | 'Resolved';
  resolution_notes: string;
  resolved_at: string | null;
  updated_by: string | null;
  created_at: string;
}

export interface DashboardData {
  kpis: {
    totalStudents: number;
    totalRooms: number;
    availableRooms: number;
    occupiedRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    monthlyCollectedFees: number;
    monthlyExpectedFees: number;
    pendingFees: number;
    pendingComplaints: number;
    todayPresentCount: number;
    todayMarkedCount: number;
  };
  monthlyFeeChart: Array<{
    month: string;
    collected: number;
    pending: number;
  }>;
  roomOccupancyByFloor: Array<{
    floor: string;
    occupied: number;
    available: number;
  }>;
  studentByCourse: Array<{
    course: string;
    count: number;
  }>;
  recentRegistrations: Student[];
  recentPayments: FeeRecord[];
}

export type ReportType =
  | 'students'
  | 'rooms'
  | 'fees'
  | 'pending_fees'
  | 'attendance'
  | 'complaints';
