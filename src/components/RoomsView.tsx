import { useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  ArrowRightLeft,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  BedDouble,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { Room, Student, UserRole } from '../types';

interface RoomsViewProps {
  userRole: UserRole;
}

interface TransferRecord {
  id: number;
  student_code: string;
  student_name: string;
  from_room: string | null;
  to_room: string | null;
  transfer_date: string;
  reason: string;
  performed_by: string;
}

const EMPTY_ROOM = {
  room_number: '',
  floor_number: 1,
  wing: 'North Wing',
  room_type: 'Double',
  capacity: 2,
  monthly_fee: 450,
  status: 'Active' as 'Active' | 'Maintenance',
  amenities: 'Wi-Fi, Study Desk, Wardrobe',
};

export function RoomsView({ userRole }: RoomsViewProps) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [floorFilter, setFloorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  // Room Add/Edit Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomForm, setRoomForm] = useState(EMPTY_ROOM);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Allocate / Transfer Modal
  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [targetRoomId, setTargetRoomId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [allocError, setAllocError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [rmRes, stRes, trRes] = await Promise.all([
        apiFetch<{ rooms: Room[] }>('/api/rooms'),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
        apiFetch<{ transfers: TransferRecord[] }>('/api/rooms/transfers'),
      ]);
      setRooms(rmRes.rooms);
      setStudents(stRes.students);
      setTransfers(trRes.transfers);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to load rooms.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openAddRoom = () => {
    setEditingRoom(null);
    setRoomForm(EMPTY_ROOM);
    setRoomError(null);
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: Room) => {
    setEditingRoom(room);
    setRoomForm({
      room_number: room.room_number,
      floor_number: room.floor_number,
      wing: room.wing,
      room_type: room.room_type,
      capacity: room.capacity,
      monthly_fee: room.monthly_fee,
      status: room.status,
      amenities: room.amenities,
    });
    setRoomError(null);
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault();
    setRoomError(null);
    try {
      if (editingRoom) {
        await apiFetch(`/api/rooms/${editingRoom.id}`, {
          method: 'PUT',
          body: JSON.stringify(roomForm),
        });
        setMessage(`Updated Room ${roomForm.room_number}.`);
      } else {
        await apiFetch('/api/rooms', {
          method: 'POST',
          body: JSON.stringify(roomForm),
        });
        setMessage(`Added Room ${roomForm.room_number}.`);
      }
      setRoomModalOpen(false);
      await loadAll();
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Failed to save room.');
    }
  };

  const handleDeleteRoom = async (room: Room) => {
    try {
      await apiFetch(`/api/rooms/${room.id}`, { method: 'DELETE' });
      setMessage(`Deleted Room ${room.room_number}.`);
      await loadAll();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Cannot delete room.');
    }
  };

  const openAllocateModal = (preselectedRoomId?: number) => {
    const unassigned = students.find((s) => !s.room_id);
    setSelectedStudentId(unassigned ? String(unassigned.id) : students[0] ? String(students[0].id) : '');
    setTargetRoomId(preselectedRoomId ? String(preselectedRoomId) : '');
    setTransferReason('');
    setAllocError(null);
    setAllocModalOpen(true);
  };

  const handleAllocateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAllocError(null);
    try {
      await apiFetch('/api/rooms/allocate', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(selectedStudentId),
          to_room_id: Number(targetRoomId),
          reason: transferReason,
        }),
      });
      setAllocModalOpen(false);
      setMessage('Room allocation / transfer completed successfully.');
      await loadAll();
    } catch (err) {
      setAllocError(err instanceof Error ? err.message : 'Allocation failed.');
    }
  };

  const floors = Array.from(new Set(rooms.map((r) => r.floor_number))).sort((a, b) => a - b);
  const filteredRooms = rooms.filter((r) => {
    if (floorFilter !== 'all' && String(r.floor_number) !== floorFilter) return false;
    if (statusFilter !== 'all' && r.availability_status !== statusFilter) return false;
    return true;
  });

  const openRoomsForAlloc = rooms.filter((r) => r.status === 'Active' && r.available_beds > 0);

  return (
    <div className="space-y-6">
      {message && (
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="text-blue-600 hover:text-blue-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Floors</option>
            {floors.map((fl) => (
              <option key={fl} value={String(fl)}>Floor {fl}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Availability</option>
            <option value="Available">Available</option>
            <option value="Partially Occupied">Partially Occupied</option>
            <option value="Full">Full</option>
            <option value="Maintenance">Maintenance</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openAllocateModal()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <ArrowRightLeft className="h-4 w-4 text-blue-600" />
            <span>Allocate / Transfer Room</span>
          </button>
          <button
            type="button"
            onClick={openAddRoom}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Room</span>
          </button>
        </div>
      </div>

      {/* Rooms Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-48 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRooms.map((room) => (
            <div
              key={room.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <BedDouble className="h-4 w-4 text-blue-600" />
                      <h3 className="text-base font-bold text-slate-900 tabular-nums">
                        Room {room.room_number}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Floor {room.floor_number} · {room.wing} · {room.room_type}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      room.availability_status === 'Available'
                        ? 'text-emerald-700'
                        : room.availability_status === 'Partially Occupied'
                        ? 'text-blue-600'
                        : room.availability_status === 'Maintenance'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {room.availability_status === 'Maintenance' ? (
                      <Wrench className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {room.availability_status}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3 text-center">
                  <div>
                    <p className="text-[11px] text-slate-500">Capacity</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">{room.capacity}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Occupied</p>
                    <p className="text-sm font-bold text-blue-600 tabular-nums">{room.occupied_beds}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Available</p>
                    <p className="text-sm font-bold text-emerald-700 tabular-nums">{room.available_beds}</p>
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800 tabular-nums">${room.monthly_fee}/mo</span> · {room.amenities}
                </div>

                {room.occupants && room.occupants.length > 0 && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Current Occupants</p>
                    <div className="space-y-1">
                      {room.occupants.map((occ) => (
                        <div key={occ.id} className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-800">{occ.full_name}</span>
                          <span className="font-mono-num text-slate-500">{occ.student_code}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                {room.status === 'Active' && room.available_beds > 0 ? (
                  <button
                    type="button"
                    onClick={() => openAllocateModal(room.id)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    + Assign Student
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">No free beds</span>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditRoom(room)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    title="Edit room"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {userRole === 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(room)}
                      className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      title="Delete room"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Transfer Log */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">Recent Room Allocations & Transfers</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-2.5">Date</th>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">From</th>
                <th className="px-4 py-2.5">To</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-5 py-2.5">Updated By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                    No room transfer history logged yet.
                  </td>
                </tr>
              ) : (
                transfers.map((t) => (
                  <tr key={t.id}>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{t.transfer_date}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {t.student_name} <span className="text-xs text-slate-500 font-mono-num">({t.student_code})</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.from_room ? `Room ${t.from_room}` : 'Unassigned'}</td>
                    <td className="px-4 py-3 font-medium text-blue-700">{t.to_room ? `Room ${t.to_room}` : '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{t.reason}</td>
                    <td className="px-5 py-3 text-slate-500">{t.performed_by}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Room Modal */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">
                {editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add Hostel Room'}
              </h3>
              <button type="button" onClick={() => setRoomModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            {roomError && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{roomError}</span>
              </div>
            )}
            <form onSubmit={handleSaveRoom} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room Number *</label>
                  <input
                    type="text"
                    required
                    value={roomForm.room_number}
                    onChange={(e) => setRoomForm({ ...roomForm, room_number: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Floor Number *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={roomForm.floor_number}
                    onChange={(e) => setRoomForm({ ...roomForm, floor_number: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Wing / Block</label>
                  <input
                    type="text"
                    value={roomForm.wing}
                    onChange={(e) => setRoomForm({ ...roomForm, wing: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room Type</label>
                  <select
                    value={roomForm.room_type}
                    onChange={(e) => setRoomForm({ ...roomForm, room_type: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option>Single</option>
                    <option>Double</option>
                    <option>Triple</option>
                    <option>4-Bed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Capacity (Beds) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={12}
                    value={roomForm.capacity}
                    onChange={(e) => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Fee ($) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="1"
                    value={roomForm.monthly_fee}
                    onChange={(e) => setRoomForm({ ...roomForm, monthly_fee: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Operational Status</label>
                <select
                  value={roomForm.status}
                  onChange={(e) => setRoomForm({ ...roomForm, status: e.target.value as 'Active' | 'Maintenance' })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Amenities</label>
                <input
                  type="text"
                  value={roomForm.amenities}
                  onChange={(e) => setRoomForm({ ...roomForm, amenities: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  {editingRoom ? 'Save Room' : 'Create Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Allocate / Transfer Modal */}
      {allocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">Room Allocation & Transfer</h3>
              <button type="button" onClick={() => setAllocModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            {allocError && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{allocError}</span>
              </div>
            )}
            <form onSubmit={handleAllocateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select Active Student *</label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Choose student...</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} ({st.student_code}) — {st.room_number ? `Currently Room ${st.room_number}` : 'Unassigned'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Destination Room *</label>
                <select
                  required
                  value={targetRoomId}
                  onChange={(e) => setTargetRoomId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Choose room with free beds...</option>
                  {openRoomsForAlloc.map((r) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_number} (Floor {r.floor_number} · {r.available_beds} bed{r.available_beds > 1 ? 's' : ''} free · ${r.monthly_fee}/mo)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason / Notes</label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="e.g. Initial check-in or floor transfer request"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAllocModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  Confirm Allocation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
