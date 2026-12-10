import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Plus, X } from 'lucide-react';
import { apiFetch, formatCurrency, getTodayISO } from '../lib/apiClient.ts';
import {
  PAYMENT_METHOD_LABELS,
  type AppointmentItem,
  type PaymentMethod,
  type PaymentRecord,
  type ReportsData,
} from '../types/barberia.ts';

export function PaymentsReportsView() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [reports, setReports] = useState<ReportsData | null>(null);
  const [pendingAppts, setPendingAppts] = useState<AppointmentItem[]>([]);
  const [methodFilter, setMethodFilter] = useState<string>('todos');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedApptId, setSelectedApptId] = useState<number>(0);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('efectivo');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const today = getTodayISO();
      const [pmtRes, repRes, apptRes] = await Promise.all([
        apiFetch<{ payments: PaymentRecord[] }>(
          `/api/payments${methodFilter !== 'todos' ? `?method=${methodFilter}` : ''}`,
        ),
        apiFetch<ReportsData>(`/api/reports?date=${today}`),
        apiFetch<{ appointments: AppointmentItem[] }>('/api/appointments'),
      ]);
      setPayments(pmtRes.payments);
      setReports(repRes);

      const unpaid = apptRes.appointments.filter(
        (a) => a.status !== 'cancelada' && a.status !== 'no_asistio' && a.paidAmount < a.totalPrice,
      );
      setPendingAppts(unpaid);
      if (unpaid[0] && selectedApptId === 0) {
        setSelectedApptId(unpaid[0].id);
        setAmount(Math.max(0, unpaid[0].totalPrice - unpaid[0].paidAmount).toFixed(2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar pagos y reportes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [methodFilter]);

  function handleApptChange(apptId: number) {
    setSelectedApptId(apptId);
    const found = pendingAppts.find((a) => a.id === apptId);
    if (found) {
      setAmount(Math.max(0, found.totalPrice - found.paidAmount).toFixed(2));
    }
  }

  async function handleSubmitPayment(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: selectedApptId,
          amount: Number(amount),
          method,
          reference,
          notes,
          markCompleted: true,
        }),
      });
      setModalOpen(false);
      setReference('');
      setNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Pagos, Ingresos y Reportes
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Control de caja en Efectivo, Yape, Plin y Transferencia · Rendimiento por servicio y barbero
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          disabled={pendingAppts.length === 0}
          className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap disabled:opacity-50 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#C9A24D]" />
          Registrar Pago
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Revenue Summary Strip */}
      {reports && (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-[#111111] text-white rounded-xl p-5">
              <p className="text-xs text-neutral-400">Ingresos del Día</p>
              <p className="mt-2 text-3xl font-mono-num font-semibold text-[#E5C878]">
                {formatCurrency(reports.totals.dailyRevenue)}
              </p>
            </div>
            <div className="bg-white border border-neutral-200 rounded-xl p-5">
              <p className="text-xs text-neutral-500">Ingresos Últimos 7 Días</p>
              <p className="mt-2 text-3xl font-mono-num font-semibold text-neutral-900">
                {formatCurrency(reports.totals.weeklyRevenue)}
              </p>
            </div>
            <div className="bg-white border border-neutral-200 rounded-xl p-5">
              <p className="text-xs text-neutral-500">Ingresos del Mes Actual</p>
              <p className="mt-2 text-3xl font-mono-num font-semibold text-neutral-900">
                {formatCurrency(reports.totals.monthlyRevenue)}
              </p>
            </div>
          </div>

          {/* Payment Method Breakdown */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {reports.byMethod.map((item) => (
              <div key={item.method} className="bg-white border border-neutral-200 rounded-xl p-4">
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span>{PAYMENT_METHOD_LABELS[item.method]}</span>
                  <span className="font-mono-num">{item.count} pagos</span>
                </div>
                <p className="mt-2 text-xl font-mono-num font-semibold text-neutral-900">
                  {formatCurrency(item.total)}
                </p>
              </div>
            ))}
          </div>

          {/* Service & Barber Reports */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200">
                <h2 className="text-sm font-semibold text-neutral-900">Servicios Más Vendidos</h2>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] text-neutral-500">
                    <th className="py-2.5 px-4">Servicio</th>
                    <th className="py-2.5 px-4 text-right">Cantidad</th>
                    <th className="py-2.5 px-4 text-right">Facturación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {reports.topServices.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-neutral-500">
                        Sin datos de servicios vendidos.
                      </td>
                    </tr>
                  ) : (
                    reports.topServices.map((s) => (
                      <tr key={s.serviceName}>
                        <td className="py-3 px-4 font-medium text-neutral-900">{s.serviceName}</td>
                        <td className="py-3 px-4 text-right font-mono-num text-neutral-700">{s.count}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-neutral-900">
                          {formatCurrency(s.revenue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200">
                <h2 className="text-sm font-semibold text-neutral-900">Rendimiento por Barbero</h2>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] text-neutral-500">
                    <th className="py-2.5 px-4">Barbero</th>
                    <th className="py-2.5 px-4 text-right">Finalizadas / Total</th>
                    <th className="py-2.5 px-4 text-right">Ingresos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {reports.barberPerformance.map((b) => (
                    <tr key={b.barberId}>
                      <td className="py-3 px-4">
                        <p className="font-medium text-neutral-900">{b.barberName}</p>
                        <p className="text-[11px] text-neutral-500">{b.specialty}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-neutral-700">
                        {b.completedAppointments} / {b.totalAppointments}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-neutral-900">
                        {formatCurrency(b.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Payment History Table */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-neutral-900">Historial de Pagos</h2>
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
            {(['todos', 'efectivo', 'yape', 'plin', 'transferencia'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethodFilter(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  methodFilter === m ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-600'
                }`}
              >
                {m === 'todos' ? 'Todos' : PAYMENT_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        {loading && payments.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">Cargando pagos...</div>
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No hay pagos registrados aún.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <th className="py-2.5 px-4">Fecha Pago</th>
                  <th className="py-2.5 px-4">Cita</th>
                  <th className="py-2.5 px-4">Cliente</th>
                  <th className="py-2.5 px-4">Barbero</th>
                  <th className="py-2.5 px-4">Método</th>
                  <th className="py-2.5 px-4">Referencia</th>
                  <th className="py-2.5 px-4 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-neutral-50">
                    <td className="py-3 px-4 font-mono-num text-neutral-600 whitespace-nowrap">
                      {new Date(p.paidAt).toLocaleString('es-PE', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 px-4 font-mono-num font-medium text-neutral-900 whitespace-nowrap">
                      {p.appointmentCode}
                    </td>
                    <td className="py-3 px-4 text-neutral-800">{p.clientName}</td>
                    <td className="py-3 px-4 text-neutral-600">{p.barberName}</td>
                    <td className="py-3 px-4 font-medium text-neutral-900">
                      {PAYMENT_METHOD_LABELS[p.method]}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-neutral-500">{p.reference || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-700 whitespace-nowrap">
                      {formatCurrency(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Register Payment */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#C9A24D]" />
                Registrar Pago
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-neutral-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitPayment} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Cita pendiente de pago</label>
                <select
                  value={selectedApptId}
                  onChange={(e) => handleApptChange(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                >
                  {pendingAppts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.client?.fullName} ({formatCurrency(a.totalPrice - a.paidAmount)} saldo)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Monto (S/) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Método de pago *</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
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
                <label className="block text-xs font-medium text-neutral-700 mb-1">Referencia / N° Operación</label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ej. Plin #90123"
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Notas</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-neutral-600">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg"
                >
                  {saving ? 'Registrando...' : 'Guardar Pago'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
