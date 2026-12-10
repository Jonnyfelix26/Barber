import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, MessageSquare, Send } from 'lucide-react';
import { apiFetch } from '../lib/apiClient.ts';
import type { AppointmentItem, NotificationRecord } from '../types/barberia.ts';

export function NotificationsView() {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [selectedApptId, setSelectedApptId] = useState<number>(0);
  const [messageDraft, setMessageDraft] = useState('');
  const [generatedId, setGeneratedId] = useState<number | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [apptRes, notifRes] = await Promise.all([
        apiFetch<{ appointments: AppointmentItem[] }>('/api/appointments'),
        apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications'),
      ]);
      const eligible = apptRes.appointments.filter((a) =>
        ['pendiente', 'confirmada'].includes(a.status),
      );
      setAppointments(eligible);
      setNotifications(notifRes.notifications);
      if (eligible[0] && selectedApptId === 0) {
        setSelectedApptId(eligible[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las notificaciones.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerate() {
    if (!selectedApptId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ notification: NotificationRecord; whatsappUrl: string | null }>(
        '/api/notifications/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            appointmentId: selectedApptId,
            ...(messageDraft.trim() ? { customMessage: messageDraft.trim() } : {}),
          }),
        },
      );
      setGeneratedId(res.notification.id);
      setMessageDraft(res.notification.message);
      setWhatsappUrl(res.whatsappUrl);
      await loadData();
      setNotice('Recordatorio generado y guardado en el historial.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el mensaje.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkSent(id: number) {
    setBusy(true);
    try {
      await apiFetch(`/api/notifications/${id}/mark-sent`, { method: 'PATCH' });
      await loadData();
      setNotice('Recordatorio marcado como enviado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar estado.');
    } finally {
      setBusy(false);
    }
  }

  const selectedAppt = appointments.find((a) => a.id === selectedApptId);
  const liveWaUrl =
    selectedAppt?.client?.phone && messageDraft
      ? `https://wa.me/${selectedAppt.client.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(messageDraft)}`
      : whatsappUrl;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-neutral-900">
          Recordatorios por WhatsApp
        </h1>
        <p className="text-sm text-neutral-500 mt-0.5">
          Genera mensajes automáticos con los datos de la cita y haz seguimiento de envíos
        </p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
          {notice}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Generator Panel */}
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#9A7209]" />
            Generar Recordatorio Automático
          </h2>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1.5">
              Seleccionar cita pendiente o confirmada
            </label>
            <select
              value={selectedApptId}
              onChange={(e) => {
                setSelectedApptId(Number(e.target.value));
                setMessageDraft('');
                setGeneratedId(null);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
            >
              {appointments.length === 0 ? (
                <option value={0}>No hay citas pendientes o confirmadas</option>
              ) : (
                appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.appointmentDate} {a.startTime} — {a.client?.fullName} ({a.client?.phone})
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={busy || !selectedApptId}
            onClick={handleGenerate}
            className="w-full py-2.5 px-4 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-[#C9A24D]" />
            {busy ? 'Generando...' : 'Generar Mensaje con Datos de Cita'}
          </button>

          {messageDraft && (
            <div className="space-y-3 pt-2 border-t border-neutral-200">
              <label className="block text-xs font-medium text-neutral-700">
                Vista previa editable del mensaje
              </label>
              <textarea
                rows={5}
                value={messageDraft}
                onChange={(e) => setMessageDraft(e.target.value)}
                className="w-full p-3 text-xs bg-neutral-50 border border-neutral-200 rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(messageDraft);
                    setNotice('Texto copiado al portapapeles.');
                  }}
                  className="px-3 py-2 text-xs font-medium bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar texto
                </button>
                {liveWaUrl && (
                  <a
                    href={liveWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir en WhatsApp
                  </a>
                )}
                {generatedId && (
                  <button
                    type="button"
                    onClick={() => handleMarkSent(generatedId)}
                    className="px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                  >
                    Marcar enviado
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* History Table */}
        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200">
            <h2 className="text-sm font-semibold text-neutral-900">
              Historial de Recordatorios Generados
            </h2>
          </div>

          {loading && notifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">Cargando historial...</div>
          ) : notifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">
              Aún no se han generado recordatorios por WhatsApp.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100">
              {notifications.map((n) => {
                const digits = n.recipientPhone.replace(/[^\d]/g, '');
                const waHref = digits.length >= 6
                  ? `https://wa.me/${digits}?text=${encodeURIComponent(n.message)}`
                  : null;
                return (
                  <div key={n.id} className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-neutral-900">{n.clientName}</span>
                        <span className="mx-1.5 text-neutral-300">·</span>
                        <span className="font-mono-num text-neutral-600">{n.recipientPhone}</span>
                        <span className="mx-1.5 text-neutral-300">·</span>
                        <span className="font-mono-num text-neutral-500">{n.appointmentCode}</span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                          n.status === 'enviado'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {n.status === 'enviado' ? 'Enviado' : 'Generado'}
                      </span>
                    </div>
                    <p className="text-neutral-600 bg-neutral-50 p-2.5 rounded-lg border border-neutral-100">
                      {n.message}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-neutral-500">
                      <span className="font-mono-num">
                        {new Date(n.createdAt).toLocaleString('es-PE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                      <div className="flex items-center gap-3">
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 font-medium hover:underline"
                          >
                            Enviar WhatsApp
                          </a>
                        )}
                        {n.status !== 'enviado' && (
                          <button
                            type="button"
                            onClick={() => handleMarkSent(n.id)}
                            className="text-neutral-800 font-medium hover:underline"
                          >
                            Marcar como enviado
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
