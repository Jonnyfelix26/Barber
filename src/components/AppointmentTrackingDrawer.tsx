import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  MessageSquare,
  Scissors,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/apiClient.ts';
import {
  PAYMENT_METHOD_LABELS,
  type AppointmentItem,
  type BarberItem,
  type PaymentMethod,
  type UserProfile,
} from '../types/barberia.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface Props {
  appointment: AppointmentItem;
  user: UserProfile;
  barbers: BarberItem[];
  onClose: () => void;
  onUpdated: (updated: AppointmentItem) => void;
  onEditClick: (appt: AppointmentItem) => void;
}

export function AppointmentTrackingDrawer({
  appointment,
  user,
  barbers,
  onClose,
  onUpdated,
  onEditClick,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Sub-panels inside drawer
  const [activeAction, setActiveAction] = useState<'none' | 'pay' | 'reschedule' | 'cancel' | 'whatsapp'>('none');

  // Payment form
  const remaining = Math.max(0, appointment.totalPrice - appointment.paidAmount);
  const [payAmount, setPayAmount] = useState(remaining > 0 ? remaining.toFixed(2) : appointment.totalPrice.toFixed(2));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('efectivo');
  const [payReference, setPayReference] = useState('');

  // Reschedule form
  const [resDate, setResDate] = useState(appointment.appointmentDate);
  const [resBarberId, setResBarberId] = useState(appointment.barberId);
  const [resTime, setResTime] = useState(appointment.startTime);
  const [resSlots, setResSlots] = useState<Array<{ time: string; endTime: string; available: boolean }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  // Cancel form
  const [cancelReason, setCancelReason] = useState('');

  // WhatsApp generator
  const [waMessage, setWaMessage] = useState('');
  const [waUrl, setWaUrl] = useState<string | null>(null);
  const [waNotifId, setWaNotifId] = useState<number | null>(null);

  const totalDuration = appointment.services.reduce((a, s) => a + s.durationMinutes, 0) || 30;

  useEffect(() => {
    const rem = Math.max(0, appointment.totalPrice - appointment.paidAmount);
    setPayAmount((rem > 0 ? rem : appointment.totalPrice).toFixed(2));
  }, [appointment.id, appointment.totalPrice, appointment.paidAmount]);

  useEffect(() => {
    if (activeAction !== 'reschedule') return;
    let active = true;
    setSlotsLoading(true);
    apiFetch<{ available: boolean; slots: Array<{ time: string; endTime: string; available: boolean }> }>(
      `/api/availability?barberId=${resBarberId}&date=${resDate}&duration=${totalDuration}`,
    )
      .then((res) => {
        if (active) setResSlots(res.slots);
      })
      .catch(() => {
        if (active) setResSlots([]);
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeAction, resBarberId, resDate, totalDuration]);

  async function runTrackingStep(step: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ appointment: AppointmentItem }>(
        `/api/appointments/${appointment.id}/tracking`,
        {
          method: 'PATCH',
          body: JSON.stringify({ step }),
        },
      );
      onUpdated(res.appointment);
      setNotice('Estado actualizado correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePaymentSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: appointment.id,
          amount: Number(payAmount),
          method: payMethod,
          reference: payReference,
          markCompleted: true,
        }),
      });
      // Re-fetch updated appointment
      const list = await apiFetch<{ appointments: AppointmentItem[] }>(
        `/api/appointments?search=${encodeURIComponent(appointment.code)}`,
      );
      if (list.appointments[0]) {
        onUpdated(list.appointments[0]);
      }
      setActiveAction('none');
      setNotice('Pago registrado y cita finalizada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar el pago.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRescheduleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ appointment: AppointmentItem }>(
        `/api/appointments/${appointment.id}/reschedule`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            barberId: resBarberId,
            appointmentDate: resDate,
            startTime: resTime,
          }),
        },
      );
      onUpdated(res.appointment);
      setActiveAction('none');
      setNotice('Cita reprogramada correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reprogramar la cita.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ appointment: AppointmentItem }>(
        `/api/appointments/${appointment.id}/cancel`,
        {
          method: 'PATCH',
          body: JSON.stringify({ reason: cancelReason }),
        },
      );
      onUpdated(res.appointment);
      setActiveAction('none');
      setNotice('Cita cancelada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cancelar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateWhatsApp() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        notification: { id: number; message: string };
        whatsappUrl: string | null;
      }>('/api/notifications/generate', {
        method: 'POST',
        body: JSON.stringify({ appointmentId: appointment.id }),
      });
      setWaNotifId(res.notification.id);
      setWaMessage(res.notification.message);
      setWaUrl(res.whatsappUrl);
      setActiveAction('whatsapp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el mensaje.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkWaSent() {
    if (!waNotifId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/notifications/${waNotifId}/mark-sent`, { method: 'PATCH' });
      setNotice('Recordatorio marcado como enviado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al marcar envío.');
    } finally {
      setBusy(false);
    }
  }

  const isStaff = user.role === 'admin' || user.role === 'barbero';
  const isPaid = appointment.paidAmount >= appointment.totalPrice && appointment.totalPrice > 0;
  const isCancelledOrNoShow = appointment.status === 'cancelada' || appointment.status === 'no_asistio';

  const steps = [
    {
      num: 1,
      title: 'Cita registrada',
      done: true,
      timestamp: appointment.createdAt,
      action: null,
    },
    {
      num: 2,
      title: 'Confirmación de barbería',
      done: Boolean(appointment.confirmedAt) || ['confirmada', 'en_atencion', 'finalizada'].includes(appointment.status),
      timestamp: appointment.confirmedAt,
      action: isStaff && !isCancelledOrNoShow && appointment.status === 'pendiente'
        ? { label: 'Confirmar cita', step: 'confirm' }
        : null,
    },
    {
      num: 3,
      title: 'Cliente llegó a la barbería',
      done: Boolean(appointment.arrivedAt),
      timestamp: appointment.arrivedAt,
      action: isStaff && !isCancelledOrNoShow && !appointment.arrivedAt
        ? { label: 'Registrar llegada', step: 'arrive' }
        : null,
    },
    {
      num: 4,
      title: 'Barbero inicia atención',
      done: Boolean(appointment.startedAt) || ['en_atencion', 'finalizada'].includes(appointment.status),
      timestamp: appointment.startedAt,
      action: isStaff && !isCancelledOrNoShow && appointment.status !== 'en_atencion' && appointment.status !== 'finalizada'
        ? { label: 'Iniciar atención', step: 'start' }
        : null,
    },
    {
      num: 5,
      title: 'Servicios realizados registrados',
      done: Boolean(appointment.servicesVerifiedAt) || appointment.status === 'finalizada',
      timestamp: appointment.servicesVerifiedAt,
      action: isStaff && !isCancelledOrNoShow && !appointment.servicesVerifiedAt && appointment.status !== 'finalizada'
        ? { label: 'Verificar servicios', step: 'verify_services' }
        : null,
    },
    {
      num: 6,
      title: 'Cita marcada como finalizada',
      done: appointment.status === 'finalizada',
      timestamp: appointment.completedAt,
      action: isStaff && !isCancelledOrNoShow && appointment.status !== 'finalizada'
        ? { label: 'Finalizar cita', step: 'complete' }
        : null,
    },
    {
      num: 7,
      title: 'Pago registrado',
      done: isPaid,
      timestamp: appointment.payments[0]?.paidAt ?? null,
      action: null,
    },
  ];

  const dynamicWaUrl =
    appointment.client?.phone
      ? `https://wa.me/${appointment.client.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(waMessage)}`
      : waUrl;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-xl bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between sticky top-0 z-10">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono-num text-sm font-semibold text-[#E5C878]">
                {appointment.code}
              </span>
              <span className="text-neutral-400">·</span>
              <span className="text-xs text-neutral-300 font-mono-num">
                {appointment.appointmentDate} · {appointment.startTime}–{appointment.endTime}
              </span>
            </div>
            <h2 className="text-lg font-semibold mt-0.5">
              {appointment.client?.fullName ?? 'Cliente'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="p-2 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Status + Info Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200">
            <StatusIndicator status={appointment.status} />
            <div className="text-right">
              <p className="text-xs text-neutral-500">Total / Pagado</p>
              <p className="font-mono-num text-sm font-semibold text-neutral-900">
                {formatCurrency(appointment.totalPrice)} /{' '}
                <span className={isPaid ? 'text-emerald-700' : 'text-amber-700'}>
                  {formatCurrency(appointment.paidAmount)}
                </span>
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          {/* Client, Barber & Services */}
          <div className="grid sm:grid-cols-2 gap-4 text-xs bg-neutral-50 border border-neutral-200 rounded-xl p-4">
            <div>
              <p className="text-neutral-500 font-medium">Cliente</p>
              <p className="font-semibold text-neutral-900 mt-0.5">{appointment.client?.fullName}</p>
              <p className="font-mono-num text-neutral-600">{appointment.client?.phone}</p>
            </div>
            <div>
              <p className="text-neutral-500 font-medium">Barbero asignado</p>
              <p className="font-semibold text-neutral-900 mt-0.5">{appointment.barber?.fullName}</p>
              <p className="text-neutral-600">{appointment.barber?.specialty}</p>
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-neutral-200">
              <p className="text-neutral-500 font-medium mb-1.5">Servicios solicitados</p>
              <div className="space-y-1">
                {appointment.services.map((s) => (
                  <div key={s.id} className="flex items-center justify-between">
                    <span className="text-neutral-800 flex items-center gap-1.5">
                      {s.completed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Scissors className="w-3.5 h-3.5 text-[#9A7209]" />
                      )}
                      {s.serviceName} ({s.durationMinutes} min)
                    </span>
                    <span className="font-mono-num font-medium">{formatCurrency(s.price)}</span>
                  </div>
                ))}
              </div>
            </div>
            {appointment.notes && (
              <div className="sm:col-span-2 pt-2 border-t border-neutral-200">
                <p className="text-neutral-500 font-medium">Observaciones</p>
                <p className="text-neutral-800 mt-0.5">{appointment.notes}</p>
              </div>
            )}
            {appointment.cancellationReason && (
              <div className="sm:col-span-2 pt-2 border-t border-red-200 text-red-800">
                <p className="font-medium">Motivo de cancelación:</p>
                <p>{appointment.cancellationReason}</p>
              </div>
            )}
          </div>

          {/* 7-Step Visual Tracking Timeline */}
          <div>
            <h3 className="text-sm font-semibold text-neutral-900 mb-3">
              Seguimiento de Atención (7 Etapas)
            </h3>
            <div className="space-y-2.5">
              {steps.map((s) => (
                <div
                  key={s.num}
                  className={`flex items-center justify-between gap-3 p-3 rounded-lg border ${
                    s.done
                      ? 'bg-[#FBF7EC]/70 border-[#C9A24D]/40'
                      : 'bg-white border-neutral-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-mono-num font-semibold shrink-0 ${
                        s.done
                          ? 'bg-[#111111] text-[#E5C878]'
                          : 'bg-neutral-100 text-neutral-500 border border-neutral-200'
                      }`}
                    >
                      {s.done ? <Check className="w-3.5 h-3.5" /> : s.num}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-xs font-medium truncate ${s.done ? 'text-neutral-900' : 'text-neutral-600'}`}>
                        {s.title}
                      </p>
                      {s.timestamp && (
                        <p className="text-[11px] font-mono-num text-neutral-500">
                          {new Date(s.timestamp).toLocaleString('es-PE', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </p>
                      )}
                    </div>
                  </div>

                  {s.action && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runTrackingStep(s.action!.step)}
                      className="px-3 py-1.5 bg-[#111111] hover:bg-neutral-800 text-white text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {s.action.label}
                    </button>
                  )}

                  {s.num === 7 && isStaff && !isPaid && !isCancelledOrNoShow && (
                    <button
                      type="button"
                      onClick={() => setActiveAction(activeAction === 'pay' ? 'none' : 'pay')}
                      className="px-3 py-1.5 bg-[#C9A24D] hover:bg-[#b58f3d] text-[#111111] text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Registrar Pago
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Action Toolbar */}
          {!isCancelledOrNoShow && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-200">
              {isStaff && (
                <button
                  type="button"
                  onClick={() => onEditClick(appointment)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Editar Cita
                </button>
              )}
              {appointment.status !== 'finalizada' && (
                <button
                  type="button"
                  onClick={() => setActiveAction(activeAction === 'reschedule' ? 'none' : 'reschedule')}
                  className="px-3 py-2 text-xs font-medium bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  Reprogramar
                </button>
              )}
              {isStaff && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateWhatsApp}
                  className="px-3 py-2 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Recordatorio WhatsApp
                </button>
              )}
              {isStaff && appointment.status !== 'finalizada' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runTrackingStep('no_show')}
                  className="px-3 py-2 text-xs font-medium bg-neutral-100 border border-neutral-300 text-neutral-700 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <UserX className="w-3.5 h-3.5" />
                  No asistió
                </button>
              )}
              {appointment.status !== 'finalizada' && (
                <button
                  type="button"
                  onClick={() => setActiveAction(activeAction === 'cancel' ? 'none' : 'cancel')}
                  className="px-3 py-2 text-xs font-medium bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar
                </button>
              )}
            </div>
          )}

          {/* Inline Action Forms */}
          {activeAction === 'pay' && (
            <form onSubmit={handlePaymentSubmit} className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-3">
              <h4 className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-[#9A7209]" />
                Registrar Pago de la Cita
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                    Monto (S/)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                    Método de pago
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Número de operación / Referencia (opcional)
                </label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="Ej. Yape #482910"
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveAction('none')}
                  className="px-3 py-1.5 text-xs text-neutral-600 hover:text-neutral-900"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-neutral-800"
                >
                  Confirmar Pago
                </button>
              </div>
            </form>
          )}

          {activeAction === 'reschedule' && (
            <form onSubmit={handleRescheduleSubmit} className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-3">
              <h4 className="text-xs font-semibold text-neutral-900">Reprogramar Cita</h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Barbero</label>
                  <select
                    value={resBarberId}
                    onChange={(e) => setResBarberId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    {barbers
                      .filter((b) => b.isActive)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.fullName}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-neutral-700 mb-1">Nueva Fecha</label>
                  <input
                    type="date"
                    required
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                  Horarios disponibles ({totalDuration} min)
                </label>
                {slotsLoading ? (
                  <p className="text-xs text-neutral-500">Consultando disponibilidad...</p>
                ) : resSlots.length === 0 ? (
                  <p className="text-xs text-amber-700">Sin turnos disponibles para esta fecha.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto">
                    {resSlots.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!slot.available}
                        onClick={() => setResTime(slot.time)}
                        className={`py-1.5 px-2 text-xs font-mono-num rounded-md border transition-colors ${
                          !slot.available
                            ? 'bg-neutral-100 text-neutral-400 border-neutral-200 line-through cursor-not-allowed'
                            : resTime === slot.time
                              ? 'bg-[#111111] text-[#E5C878] border-[#111111]'
                              : 'bg-white text-neutral-800 border-neutral-300 hover:border-[#C9A24D]'
                        }`}
                      >
                        {slot.time}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveAction('none')}
                  className="px-3 py-1.5 text-xs text-neutral-600"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 bg-[#111111] text-white text-xs font-medium rounded-lg"
                >
                  Guardar Nuevo Horario
                </button>
              </div>
            </form>
          )}

          {activeAction === 'cancel' && (
            <form onSubmit={handleCancelSubmit} className="p-4 bg-red-50/70 border border-red-200 rounded-xl space-y-3">
              <h4 className="text-xs font-semibold text-red-900">Cancelar Cita</h4>
              <textarea
                rows={2}
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Indica el motivo de la cancelación..."
                className="w-full px-3 py-2 text-xs bg-white border border-red-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveAction('none')}
                  className="px-3 py-1.5 text-xs text-neutral-600"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 bg-red-700 text-white text-xs font-medium rounded-lg hover:bg-red-800"
                >
                  Confirmar Cancelación
                </button>
              </div>
            </form>
          )}

          {activeAction === 'whatsapp' && (
            <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3">
              <h4 className="text-xs font-semibold text-emerald-900">
                Mensaje de Recordatorio por WhatsApp
              </h4>
              <textarea
                rows={4}
                value={waMessage}
                onChange={(e) => setWaMessage(e.target.value)}
                className="w-full p-2.5 text-xs bg-white border border-emerald-200 rounded-lg"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(waMessage);
                      setNotice('Mensaje copiado al portapapeles.');
                    }}
                    className="px-3 py-1.5 bg-white border border-neutral-300 text-xs font-medium rounded-lg flex items-center gap-1.5 hover:bg-neutral-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </button>
                  {dynamicWaUrl && (
                    <a
                      href={dynamicWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 hover:bg-emerald-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Enviar por WhatsApp
                    </a>
                  )}
                </div>
                {waNotifId && (
                  <button
                    type="button"
                    onClick={handleMarkWaSent}
                    className="px-3 py-1.5 text-xs font-medium text-emerald-900 underline"
                  >
                    Marcar como enviado
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
