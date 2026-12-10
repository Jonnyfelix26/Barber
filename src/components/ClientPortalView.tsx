import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, Clock, Scissors } from 'lucide-react';
import { apiFetch, formatCurrency, getTodayISO } from '../lib/apiClient.ts';
import type { AppointmentItem, BarberItem, ServiceItem, UserProfile } from '../types/barberia.ts';
import { AvatarWithFallback } from './AvatarWithFallback.tsx';
import { StatusIndicator } from './StatusIndicator.tsx';

interface Props {
  user: UserProfile;
  services: ServiceItem[];
  barbers: BarberItem[];
  onOpenAppointment: (appt: AppointmentItem) => void;
  refreshTrigger: number;
  onRefresh: () => void;
}

export function ClientPortalView({
  user,
  services,
  barbers,
  onOpenAppointment,
  refreshTrigger,
  onRefresh,
}: Props) {
  const activeServices = services.filter((s) => s.isActive);
  const activeBarbers = barbers.filter((b) => b.isActive);

  const [myAppointments, setMyAppointments] = useState<AppointmentItem[]>([]);
  const [selectedServices, setSelectedServices] = useState<number[]>(
    activeServices[0] ? [activeServices[0].id] : [],
  );
  const [selectedBarberId, setSelectedBarberId] = useState<number>(activeBarbers[0]?.id ?? 0);
  const [date, setDate] = useState(getTodayISO());
  const [startTime, setStartTime] = useState('');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [notes, setNotes] = useState('');

  const [slots, setSlots] = useState<Array<{ time: string; endTime: string; available: boolean }>>([]);
  const [slotsReason, setSlotsReason] = useState<string | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (selectedServices.length === 0 && activeServices[0]) {
      setSelectedServices([activeServices[0].id]);
    }
    if (!selectedBarberId && activeBarbers[0]) {
      setSelectedBarberId(activeBarbers[0].id);
    }
  }, [activeServices, activeBarbers, selectedServices.length, selectedBarberId]);

  useEffect(() => {
    apiFetch<{ appointments: AppointmentItem[] }>('/api/appointments')
      .then((res) => setMyAppointments(res.appointments))
      .catch((err) => console.error('Failed to load client appointments:', err));
  }, [refreshTrigger]);

  const totalDuration =
    activeServices
      .filter((s) => selectedServices.includes(s.id))
      .reduce((acc, s) => acc + s.durationMinutes, 0) || 30;
  const totalPrice = activeServices
    .filter((s) => selectedServices.includes(s.id))
    .reduce((acc, s) => acc + s.price, 0);

  useEffect(() => {
    if (!selectedBarberId || !date) return;
    let active = true;
    setSlotsLoading(true);
    setSlotsReason(null);
    apiFetch<{
      available: boolean;
      reason?: string;
      slots: Array<{ time: string; endTime: string; available: boolean }>;
    }>(`/api/availability?barberId=${selectedBarberId}&date=${date}&duration=${totalDuration}`)
      .then((res) => {
        if (!active) return;
        setSlots(res.slots);
        if (!res.available && res.reason) setSlotsReason(res.reason);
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
  }, [selectedBarberId, date, totalDuration, refreshTrigger]);

  function toggleService(id: number) {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleBook(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (selectedServices.length === 0) {
      setError('Selecciona al menos un servicio.');
      return;
    }
    if (!startTime) {
      setError('Elige un horario disponible.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ appointment: AppointmentItem }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          barberId: selectedBarberId,
          serviceIds: selectedServices,
          appointmentDate: date,
          startTime,
          clientPhone: phone,
          notes,
        }),
      });
      setSuccess(`Cita ${res.appointment.code} reservada con éxito para el ${date} a las ${startTime}.`);
      setStartTime('');
      setNotes('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la reserva.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-neutral-900">
          Bienvenido, {user.fullName}
        </h1>
        <p className="text-sm text-neutral-500 mt-0.5">
          Reserva tu próxima atención eligiendo servicio, barbero especialista y horario disponible
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Booking Form */}
        <form
          onSubmit={handleBook}
          className="lg:col-span-7 bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 space-y-6"
        >
          <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
            <Scissors className="w-4 h-4 text-[#9A7209]" />
            Solicitar Nueva Cita
          </h2>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* 1. Services */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-neutral-900">1. Elige tus servicios</span>
              <span className="font-mono-num text-neutral-600">
                {totalDuration} min · {formatCurrency(totalPrice)}
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {activeServices.map((svc) => {
                const active = selectedServices.includes(svc.id);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => toggleService(svc.id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'bg-[#FBF7EC] border-[#C9A24D] text-neutral-900'
                        : 'bg-white border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{svc.name}</span>
                      <span className="text-xs font-mono-num font-semibold text-[#9A7209]">
                        {formatCurrency(svc.price)}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-1 line-clamp-2">
                      {svc.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Barber */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-neutral-900">
              2. Elige tu barbero
            </span>
            <div className="grid sm:grid-cols-3 gap-2.5">
              {activeBarbers.map((b) => {
                const selected = selectedBarberId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBarberId(b.id);
                      setStartTime('');
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors flex items-center gap-2.5 ${
                      selected
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-white border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <AvatarWithFallback src={b.photoUrl} name={b.fullName} sizeClass="w-10 h-10" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{b.fullName}</p>
                      <p
                        className={`text-[11px] truncate ${
                          selected ? 'text-[#E5C878]' : 'text-neutral-500'
                        }`}
                      >
                        {b.specialty}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Date & Available Hours */}
          <div className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                  3. Fecha
                </label>
                <input
                  type="date"
                  min={getTodayISO()}
                  required
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setStartTime('');
                  }}
                  className="w-full px-3 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-900 mb-1.5">
                  Celular de contacto (WhatsApp)
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+51 987 654 321"
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-neutral-900 mb-1.5">
                4. Horario disponible
              </span>
              {slotsLoading ? (
                <p className="text-xs text-neutral-500">Consultando horarios...</p>
              ) : slotsReason ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-lg">
                  {slotsReason}
                </p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto p-0.5">
                  {slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setStartTime(slot.time)}
                      className={`py-2 px-2 text-xs font-mono-num rounded-lg border transition-colors ${
                        !slot.available
                          ? 'bg-neutral-100 text-neutral-400 border-neutral-200 line-through cursor-not-allowed'
                          : startTime === slot.time
                            ? 'bg-[#111111] text-[#E5C878] border-[#111111] font-semibold'
                            : 'bg-white text-neutral-800 border-neutral-300 hover:border-[#C9A24D]'
                      }`}
                    >
                      {slot.time}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Indicaciones o estilo preferido (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Degradado medio con línea natural"
                className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
          >
            {submitting ? 'Reservando...' : `Confirmar Reserva (${formatCurrency(totalPrice)})`}
          </button>
        </form>

        {/* Client Appointments History */}
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#9A7209]" />
              Mis Citas e Historial
            </h2>
            <span className="text-xs font-mono-num text-neutral-500">
              {myAppointments.length} registradas
            </span>
          </div>

          {myAppointments.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-neutral-500">
              <Clock className="w-7 h-7 mx-auto text-neutral-300" />
              <p className="text-xs">
                Aún no tienes citas reservadas. Usa el formulario para solicitar tu primer turno.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 max-h-[600px] overflow-y-auto">
              {myAppointments.map((ap) => (
                <div
                  key={ap.id}
                  onClick={() => onOpenAppointment(ap)}
                  className="p-4 hover:bg-neutral-50 cursor-pointer transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-semibold text-neutral-900">
                      {ap.code} · {ap.appointmentDate} {ap.startTime}
                    </span>
                    <StatusIndicator status={ap.status} />
                  </div>
                  <p className="text-xs text-neutral-700">
                    {ap.services.map((s) => s.serviceName).join(', ')}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-neutral-500">
                    <span>Barbero: {ap.barber?.fullName}</span>
                    <span className="font-mono-num font-semibold text-neutral-900">
                      {formatCurrency(ap.totalPrice)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
