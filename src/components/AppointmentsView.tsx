import { useEffect, useState, type FormEvent } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, formatCurrency, getTodayISO } from '../lib/apiClient.ts';
import {
  STATUS_LABELS,
  type AppointmentItem,
  type AppointmentStatus,
  type BarberItem,
  type ClientItem,
  type ServiceItem,
  type UserProfile,
} from '../types/barberia.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface Props {
  user: UserProfile;
  services: ServiceItem[];
  barbers: BarberItem[];
  selectedAppointment: AppointmentItem | null;
  onSelectAppointment: (appt: AppointmentItem) => void;
  editTarget: AppointmentItem | null;
  onClearEditTarget: () => void;
  statusFilterRequest?: string | null;
  onClearStatusFilterRequest?: () => void;
  refreshTrigger: number;
  onRefresh: () => void;
}

type ViewMode = 'lista' | 'diario' | 'semanal' | 'mensual';

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getWeekDates(centerDate: string): string[] {
  const d = new Date(`${centerDate}T12:00:00Z`);
  const day = d.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = addDays(centerDate, diffToMon);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

function getMonthCalendarDates(dateStr: string): string[] {
  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(5, 7)) - 1;
  const firstDay = new Date(Date.UTC(year, month, 1, 12));
  const startOffset = firstDay.getUTCDay() === 0 ? 6 : firstDay.getUTCDay() - 1;
  const startGrid = new Date(firstDay);
  startGrid.setUTCDate(firstDay.getUTCDate() - startOffset);

  return Array.from({ length: 42 }, (_, i) => {
    const cell = new Date(startGrid);
    cell.setUTCDate(startGrid.getUTCDate() + i);
    return cell.toISOString().slice(0, 10);
  });
}

export function AppointmentsView({
  user,
  services,
  barbers,
  onSelectAppointment,
  editTarget,
  onClearEditTarget,
  statusFilterRequest,
  onClearStatusFilterRequest,
  refreshTrigger,
  onRefresh,
}: Props) {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('lista');
  const [anchorDate, setAnchorDate] = useState(getTodayISO());
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [barberFilter, setBarberFilter] = useState<string>('todos');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (statusFilterRequest) {
      setViewMode('lista');
      setStatusFilter(statusFilterRequest);
      onClearStatusFilterRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilterRequest]);

  // Modal state for Create / Edit Appointment
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<AppointmentItem | null>(null);
  const [clientMode, setClientMode] = useState<'existing' | 'new'>('new');
  const [selectedClientId, setSelectedClientId] = useState<number>(0);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [formBarberId, setFormBarberId] = useState<number>(barbers.find((b) => b.isActive)?.id ?? 1);
  const [formDate, setFormDate] = useState(getTodayISO());
  const [formServiceIds, setFormServiceIds] = useState<number[]>([]);
  const [formStartTime, setFormStartTime] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formInitialStatus, setFormInitialStatus] = useState<'pendiente' | 'confirmada'>('confirmada');
  const [slots, setSlots] = useState<Array<{ time: string; endTime: string; available: boolean }>>([]);
  const [slotsReason, setSlotsReason] = useState<string | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeServices = services.filter((s) => s.isActive);
  const activeBarbers = barbers.filter((b) => b.isActive);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (statusFilter !== 'todos') params.set('status', statusFilter);
    if (barberFilter !== 'todos') params.set('barberId', barberFilter);
    if (search.trim()) params.set('search', search.trim());

    if (viewMode === 'diario') {
      params.set('date', anchorDate);
    } else if (viewMode === 'semanal') {
      const week = getWeekDates(anchorDate);
      params.set('from', week[0]!);
      params.set('to', week[6]!);
    } else if (viewMode === 'mensual') {
      const monthCells = getMonthCalendarDates(anchorDate);
      params.set('from', monthCells[0]!);
      params.set('to', monthCells[monthCells.length - 1]!);
    }

    Promise.all([
      apiFetch<{ appointments: AppointmentItem[] }>(`/api/appointments?${params.toString()}`),
      user.role !== 'cliente'
        ? apiFetch<{ clients: ClientItem[] }>('/api/clients')
        : Promise.resolve({ clients: [] }),
    ])
      .then(([apptRes, clientRes]) => {
        if (!active) return;
        setAppointments(apptRes.appointments);
        setClients(clientRes.clients);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Error al cargar citas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [viewMode, anchorDate, statusFilter, barberFilter, search, refreshTrigger, user.role]);

  const selectedDuration =
    activeServices
      .filter((s) => formServiceIds.includes(s.id))
      .reduce((acc, s) => acc + s.durationMinutes, 0) || 30;

  const selectedTotal = activeServices
    .filter((s) => formServiceIds.includes(s.id))
    .reduce((acc, s) => acc + s.price, 0);

  useEffect(() => {
    if (!modalOpen || !formBarberId || !formDate) return;
    let active = true;
    setSlotsLoading(true);
    setSlotsReason(null);
    apiFetch<{
      available: boolean;
      reason?: string;
      slots: Array<{ time: string; endTime: string; available: boolean }>;
    }>(`/api/availability?barberId=${formBarberId}&date=${formDate}&duration=${selectedDuration}`)
      .then((res) => {
        if (!active) return;
        setSlots(res.slots);
        if (!res.available && res.reason) {
          setSlotsReason(res.reason);
        }
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, formBarberId, formDate, selectedDuration]);

  function openNewModal(presetDate?: string, presetBarberId?: number, presetTime?: string) {
    setEditingAppt(null);
    setFormError(null);
    setClientMode(clients.length > 0 ? 'existing' : 'new');
    setSelectedClientId(clients[0]?.id ?? 0);
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setFormBarberId(presetBarberId ?? user.barberId ?? activeBarbers[0]?.id ?? 1);
    setFormDate(presetDate ?? anchorDate);
    setFormServiceIds(activeServices[0] ? [activeServices[0].id] : []);
    setFormStartTime(presetTime ?? '');
    setFormNotes('');
    setFormInitialStatus('confirmada');
    setModalOpen(true);
  }

  function openEditModal(appt: AppointmentItem) {
    setEditingAppt(appt);
    setFormError(null);
    setFormBarberId(appt.barberId);
    setFormDate(appt.appointmentDate);
    setFormServiceIds(appt.services.map((s) => s.serviceId));
    setFormStartTime(appt.startTime);
    setFormNotes(appt.notes ?? '');
    setModalOpen(true);
  }

  useEffect(() => {
    if (editTarget) {
      openEditModal(editTarget);
      onClearEditTarget();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTarget]);

  function toggleService(id: number) {
    setFormServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSaveAppointment(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (formServiceIds.length === 0) {
      setFormError('Selecciona al menos un servicio.');
      return;
    }
    if (!formStartTime) {
      setFormError('Selecciona una hora disponible.');
      return;
    }

    setSaving(true);
    try {
      if (editingAppt) {
        const res = await apiFetch<{ appointment: AppointmentItem }>(
          `/api/appointments/${editingAppt.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              barberId: formBarberId,
              appointmentDate: formDate,
              startTime: formStartTime,
              serviceIds: formServiceIds,
              notes: formNotes,
            }),
          },
        );
        onSelectAppointment(res.appointment);
      } else {
        const payload =
          clientMode === 'existing' && selectedClientId > 0
            ? {
                clientId: selectedClientId,
                barberId: formBarberId,
                appointmentDate: formDate,
                startTime: formStartTime,
                serviceIds: formServiceIds,
                notes: formNotes,
                initialStatus: formInitialStatus,
              }
            : {
                clientName,
                clientPhone,
                clientEmail,
                barberId: formBarberId,
                appointmentDate: formDate,
                startTime: formStartTime,
                serviceIds: formServiceIds,
                notes: formNotes,
                initialStatus: formInitialStatus,
              };

        await apiFetch('/api/appointments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la cita.');
    } finally {
      setSaving(false);
    }
  }

  function stepPeriod(direction: -1 | 1) {
    if (viewMode === 'diario') {
      setAnchorDate(addDays(anchorDate, direction));
    } else if (viewMode === 'semanal') {
      setAnchorDate(addDays(anchorDate, direction * 7));
    } else if (viewMode === 'mensual') {
      const d = new Date(`${anchorDate}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + direction);
      setAnchorDate(d.toISOString().slice(0, 10));
    }
  }

  const weekDates = getWeekDates(anchorDate);
  const monthCells = getMonthCalendarDates(anchorDate);
  const dailyHours = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Gestión de Citas y Agenda
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Calendario interactivo, validación anti-cruce y seguimiento de atención
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNewModal()}
          className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#C9A24D]" />
          Nueva Cita
        </button>
      </div>

      {/* Controls & View Modes */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* View Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200 self-start overflow-x-auto">
            {(
              [
                { id: 'lista', label: 'Lista', icon: List },
                { id: 'diario', label: 'Diario', icon: CalendarIcon },
                { id: 'semanal', label: 'Semanal', icon: CalendarIcon },
                { id: 'mensual', label: 'Mensual', icon: CalendarIcon },
              ] as const
            ).map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    viewMode === mode.id
                      ? 'bg-white text-neutral-900 shadow-xs border border-neutral-200'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>

          {/* Date Navigation when in Calendar views */}
          {viewMode !== 'lista' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepPeriod(-1)}
                aria-label="Anterior"
                className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num border border-neutral-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => stepPeriod(1)}
                aria-label="Siguiente"
                className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(getTodayISO())}
                className="px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
              >
                Hoy
              </button>
            </div>
          )}

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar código, cliente o celular..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
              />
            </div>

            {user.role === 'admin' && (
              <select
                value={barberFilter}
                onChange={(e) => setBarberFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg"
              >
                <option value="todos">Todos los barberos</option>
                {barbers.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.fullName}
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg"
            >
              <option value="todos">Todos los estados</option>
              {(Object.keys(STATUS_LABELS) as AppointmentStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      {/* VIEW 1: LISTA */}
      {viewMode === 'lista' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-neutral-500">Cargando citas...</div>
          ) : appointments.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm text-neutral-600">
                No se encontraron citas con los filtros actuales.
              </p>
              <button
                type="button"
                onClick={() => openNewModal()}
                className="px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg"
              >
                Registrar Nueva Cita
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                    <th className="py-2.5 px-4">Código</th>
                    <th className="py-2.5 px-4">Fecha & Hora</th>
                    <th className="py-2.5 px-4">Cliente</th>
                    <th className="py-2.5 px-4">Barbero</th>
                    <th className="py-2.5 px-4">Servicios</th>
                    <th className="py-2.5 px-4">Estado</th>
                    <th className="py-2.5 px-4 text-right">Precio / Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {appointments.map((appt) => (
                    <tr
                      key={appt.id}
                      onClick={() => onSelectAppointment(appt)}
                      className="hover:bg-neutral-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-num font-medium text-neutral-900 whitespace-nowrap">
                        {appt.code}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-neutral-700 whitespace-nowrap">
                        {appt.appointmentDate} · {appt.startTime}–{appt.endTime}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-neutral-900">{appt.client?.fullName}</p>
                        <p className="text-[11px] font-mono-num text-neutral-500">{appt.client?.phone}</p>
                      </td>
                      <td className="py-3 px-4 text-neutral-700 whitespace-nowrap">
                        {appt.barber?.fullName}
                      </td>
                      <td className="py-3 px-4 text-neutral-600 max-w-xs truncate">
                        {appt.services.map((s) => s.serviceName).join(', ')}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={appt.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                        <p className="font-semibold text-neutral-900">
                          {formatCurrency(appt.totalPrice)}
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          Pagado: {formatCurrency(appt.paidAmount)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CALENDARIO DIARIO */}
      {viewMode === 'diario' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid border-b border-neutral-200 bg-neutral-50" style={{ gridTemplateColumns: `80px repeat(${Math.max(1, activeBarbers.length)}, 1fr)` }}>
              <div className="p-3 text-xs font-semibold text-neutral-500">Hora</div>
              {activeBarbers.map((b) => (
                <div key={b.id} className="p-3 text-xs font-semibold text-neutral-900 border-l border-neutral-200">
                  {b.fullName}
                </div>
              ))}
            </div>
            {dailyHours.map((hour) => {
              const hourNum = Number(hour.slice(0, 2));
              return (
                <div
                  key={hour}
                  className="grid border-b border-neutral-100 min-h-[64px]"
                  style={{ gridTemplateColumns: `80px repeat(${Math.max(1, activeBarbers.length)}, 1fr)` }}
                >
                  <div className="p-3 text-xs font-mono-num text-neutral-500 bg-neutral-50/50">
                    {hour}
                  </div>
                  {activeBarbers.map((barber) => {
                    const slotAppts = appointments.filter((a) => {
                      const startH = Number(a.startTime.slice(0, 2));
                      return a.barberId === barber.id && a.appointmentDate === anchorDate && startH === hourNum;
                    });

                    return (
                      <div
                        key={barber.id}
                        className="p-1.5 border-l border-neutral-100 flex flex-col gap-1.5 relative group"
                      >
                        {slotAppts.map((ap) => (
                          <button
                            key={ap.id}
                            type="button"
                            onClick={() => onSelectAppointment(ap)}
                            className="w-full text-left p-2 rounded-lg bg-[#FBF7EC] border border-[#C9A24D]/60 hover:border-[#111111] transition-colors"
                          >
                            <div className="flex items-center justify-between text-[11px] font-mono-num font-semibold text-neutral-900">
                              <span>{ap.startTime}–{ap.endTime}</span>
                              <span>{STATUS_LABELS[ap.status]}</span>
                            </div>
                            <p className="text-xs font-medium text-neutral-900 truncate mt-0.5">
                              {ap.client?.fullName}
                            </p>
                          </button>
                        ))}
                        {slotAppts.length === 0 && (
                          <button
                            type="button"
                            onClick={() => openNewModal(anchorDate, barber.id, hour)}
                            className="w-full h-full min-h-[44px] rounded-md text-[11px] text-transparent group-hover:text-neutral-500 group-hover:bg-neutral-50 transition-colors"
                          >
                            + Agendar {hour}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 3: CALENDARIO SEMANAL */}
      {viewMode === 'semanal' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDates.map((d) => {
            const dayAppts = appointments.filter((a) => a.appointmentDate === d);
            const isToday = d === getTodayISO();
            return (
              <div
                key={d}
                className={`bg-white border rounded-xl p-3 flex flex-col min-h-[240px] ${
                  isToday ? 'border-[#C9A24D]' : 'border-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-neutral-100">
                  <span className="text-xs font-mono-num font-semibold text-neutral-900">
                    {d.slice(8, 10)}/{d.slice(5, 7)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openNewModal(d)}
                    className="text-[11px] text-[#9A7209] hover:underline"
                  >
                    + Cita
                  </button>
                </div>
                <div className="space-y-1.5 flex-1">
                  {dayAppts.length === 0 ? (
                    <p className="text-[11px] text-neutral-400 text-center py-6">Sin citas</p>
                  ) : (
                    dayAppts.map((ap) => (
                      <button
                        key={ap.id}
                        type="button"
                        onClick={() => onSelectAppointment(ap)}
                        className="w-full text-left p-2 rounded-lg bg-neutral-50 hover:bg-[#FBF7EC] border border-neutral-200 transition-colors"
                      >
                        <p className="text-[11px] font-mono-num font-semibold text-neutral-900">
                          {ap.startTime} · {STATUS_LABELS[ap.status]}
                        </p>
                        <p className="text-xs font-medium text-neutral-800 truncate">
                          {ap.client?.fullName}
                        </p>
                        <p className="text-[11px] text-neutral-500 truncate">{ap.barber?.fullName}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 4: CALENDARIO MENSUAL */}
      {viewMode === 'mensual' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 text-center py-2">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-neutral-100">
            {monthCells.map((d) => {
              const inMonth = d.slice(0, 7) === anchorDate.slice(0, 7);
              const dayAppts = appointments.filter((a) => a.appointmentDate === d);
              return (
                <div
                  key={d}
                  onClick={() => {
                    setAnchorDate(d);
                    setViewMode('diario');
                  }}
                  className={`min-h-[96px] p-2 cursor-pointer hover:bg-neutral-50 transition-colors ${
                    inMonth ? 'bg-white' : 'bg-neutral-50/60 text-neutral-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-mono-num font-semibold ${
                        d === getTodayISO() ? 'text-[#9A7209]' : ''
                      }`}
                    >
                      {d.slice(8, 10)}
                    </span>
                    {dayAppts.length > 0 && (
                      <span className="text-[10px] font-mono-num font-semibold text-neutral-700">
                        {dayAppts.length} cita{dayAppts.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {dayAppts.slice(0, 2).map((ap) => (
                      <div
                        key={ap.id}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#FBF7EC] border border-[#C9A24D]/40 text-neutral-900 truncate font-mono-num"
                      >
                        {ap.startTime} {ap.client?.fullName}
                      </div>
                    ))}
                    {dayAppts.length > 2 && (
                      <p className="text-[10px] text-neutral-500">+{dayAppts.length - 2} más</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal: Registrar / Editar Cita */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between sticky top-0 z-10">
              <h2 className="font-display text-2xl font-semibold">
                {editingAppt ? `Editar Cita ${editingAppt.code}` : 'Registrar Nueva Cita'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAppointment} className="p-6 space-y-5">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              {/* Client section when creating */}
              {!editingAppt && user.role !== 'cliente' && (
                <div className="space-y-3 pb-4 border-b border-neutral-200">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-neutral-900">Datos del Cliente</label>
                    <div className="flex items-center gap-1 p-0.5 bg-neutral-100 rounded-md">
                      <button
                        type="button"
                        onClick={() => setClientMode('existing')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                          clientMode === 'existing' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
                        }`}
                      >
                        Cliente existente
                      </button>
                      <button
                        type="button"
                        onClick={() => setClientMode('new')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                          clientMode === 'new' ? 'bg-white shadow-xs text-neutral-900' : 'text-neutral-600'
                        }`}
                      >
                        Cliente nuevo
                      </button>
                    </div>
                  </div>

                  {clientMode === 'existing' && clients.length > 0 ? (
                    <select
                      value={selectedClientId}
                      onChange={(e) => setSelectedClientId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName} — {c.phone}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="grid sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Nombres y apellidos *"
                        className="px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                      />
                      <input
                        type="tel"
                        required
                        value={clientPhone}
                        onChange={(e) => setClientPhone(e.target.value)}
                        placeholder="Celular (+51 9...) *"
                        className="px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                      />
                      <input
                        type="email"
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="Correo (opcional)"
                        className="px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Services Selection */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-neutral-900">
                    Servicios Solicitados
                  </label>
                  <span className="text-xs font-mono-num text-neutral-600">
                    {selectedDuration} min · {formatCurrency(selectedTotal)}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {activeServices.map((svc) => {
                    const checked = formServiceIds.includes(svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => toggleService(svc.id)}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          checked
                            ? 'bg-[#FBF7EC] border-[#C9A24D] text-neutral-900'
                            : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">{svc.name}</span>
                          <span className="text-xs font-mono-num font-semibold text-[#9A7209]">
                            {formatCurrency(svc.price)}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-500 mt-0.5 font-mono-num">
                          Duración estimada: {svc.durationMinutes} min
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Barber & Date */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                    Barbero Asignado
                  </label>
                  <select
                    value={formBarberId}
                    onChange={(e) => {
                      setFormBarberId(Number(e.target.value));
                      setFormStartTime('');
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    {activeBarbers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.fullName} — {b.specialty}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                    Fecha de la Cita
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => {
                      setFormDate(e.target.value);
                      setFormStartTime('');
                    }}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Real-time Slot Availability Grid */}
              <div>
                <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                  Horarios Disponibles (Prevención automática de cruces)
                </label>
                {slotsLoading ? (
                  <p className="text-xs text-neutral-500 py-2">Verificando agenda del barbero...</p>
                ) : slotsReason ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    {slotsReason}
                  </p>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
                    {slots.map((slot) => {
                      const isCurrentEditingSlot =
                        editingAppt &&
                        editingAppt.barberId === formBarberId &&
                        editingAppt.appointmentDate === formDate &&
                        editingAppt.startTime === slot.time;
                      const enabled = slot.available || isCurrentEditingSlot;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!enabled}
                          onClick={() => setFormStartTime(slot.time)}
                          className={`py-2 px-2 text-xs font-mono-num rounded-lg border transition-colors ${
                            !enabled
                              ? 'bg-neutral-100 text-neutral-400 border-neutral-200 line-through cursor-not-allowed'
                              : formStartTime === slot.time
                                ? 'bg-[#111111] text-[#E5C878] border-[#111111] font-semibold'
                                : 'bg-white text-neutral-800 border-neutral-300 hover:border-[#C9A24D]'
                          }`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Status & Observations */}
              <div className="grid sm:grid-cols-2 gap-4">
                {!editingAppt && user.role !== 'cliente' && (
                  <div>
                    <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                      Estado Inicial
                    </label>
                    <select
                      value={formInitialStatus}
                      onChange={(e) => setFormInitialStatus(e.target.value as 'pendiente' | 'confirmada')}
                      className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                    >
                      <option value="confirmada">Confirmada</option>
                      <option value="pendiente">Pendiente</option>
                    </select>
                  </div>
                )}
                <div className={!editingAppt && user.role !== 'cliente' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                    Observaciones
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Preferencias de corte, puntualidad, etc."
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-neutral-600 hover:text-neutral-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : editingAppt ? 'Actualizar Cita' : 'Confirmar Registro de Cita'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
