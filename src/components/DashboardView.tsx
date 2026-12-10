import { useEffect, useState } from 'react';
import {
  CalendarCheck,
  Clock,
  DollarSign,
  Scissors,
  Users,
  XCircle,
  ArrowRight,
} from 'lucide-react';
import { apiFetch, formatCurrency, getTodayISO } from '../lib/apiClient.ts';
import type { AppointmentItem, DashboardData, UserProfile } from '../types/barberia.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface Props {
  user: UserProfile;
  onOpenAppointment: (appt: AppointmentItem) => void;
  onNavigate: (tab: string) => void;
}

export function DashboardView({ user, onOpenAppointment, onNavigate }: Props) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<DashboardData>(`/api/dashboard?date=${selectedDate}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Error al cargar el panel.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-neutral-200 rounded-xl" />
          ))}
        </div>
        <div className="h-72 bg-white border border-neutral-200 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { summary, topServices, upcomingAppointments, dailySeries } = data;
  const maxRevenue = Math.max(100, ...dailySeries.map((d) => d.revenue));
  const maxAppointments = Math.max(4, ...dailySeries.map((d) => d.appointments));

  const kpis = [
    {
      label: 'Citas del día',
      value: summary.totalToday,
      icon: CalendarCheck,
      tone: 'text-neutral-900',
    },
    {
      label: 'Pendientes',
      value: summary.pendingCount,
      icon: Clock,
      tone: 'text-amber-700',
    },
    {
      label: 'Confirmadas',
      value: summary.confirmedCount,
      icon: Scissors,
      tone: 'text-[#9A7209]',
    },
    {
      label: 'Canceladas / Aus.',
      value: summary.cancelledCount,
      icon: XCircle,
      tone: 'text-red-700',
    },
    {
      label: 'Clientes registrados',
      value: summary.clientsCount,
      icon: Users,
      tone: 'text-neutral-900',
    },
    {
      label: 'Ingresos del día',
      value: formatCurrency(summary.revenueToday),
      icon: DollarSign,
      tone: 'text-emerald-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            {user.role === 'barbero' ? 'Mi Resumen Operativo' : 'Panel Principal'}
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Métricas en tiempo real sincronizadas con PostgreSQL
          </p>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Fecha del panel"
            className="px-3 py-2 text-xs font-mono-num bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
          />
          <button
            type="button"
            onClick={() => onNavigate('citas')}
            className="px-4 py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span>Gestionar Citas</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#C9A24D]" />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-neutral-500">
                <span className="text-xs font-medium truncate pr-2">{kpi.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.tone}`} />
              </div>
              <p className={`mt-3 text-2xl font-semibold font-mono-num ${kpi.tone}`}>
                {kpi.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Charts & Top Services Row */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Dual Bar Chart: Ingresos & Citas últimos 14 días */}
        <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">
                Ingresos y Volumen de Citas (Últimos 14 días)
              </h2>
              <p className="text-xs text-neutral-500">
                Barras oscuras indican ingresos cobrados · Indicador dorado muestra cantidad de citas
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-neutral-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#111111]" />
                Ingresos (S/)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#C9A24D]" />
                Citas
              </span>
            </div>
          </div>

          <div className="h-56 flex items-end gap-1.5 sm:gap-2.5 pt-6 border-b border-neutral-200 pb-2 relative">
            {dailySeries.map((day) => {
              const revHeight = Math.max(4, Math.round((day.revenue / maxRevenue) * 165));
              const apptHeight = Math.max(4, Math.round((day.appointments / maxAppointments) * 165));
              const isHovered = hoveredDay === day.date;

              return (
                <div
                  key={day.date}
                  onMouseEnter={() => setHoveredDay(day.date)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full group relative cursor-pointer"
                >
                  {isHovered && (
                    <div className="absolute -top-2 z-20 bg-[#111111] text-white text-[11px] px-2.5 py-1.5 rounded-md shadow-lg whitespace-nowrap pointer-events-none">
                      <p className="font-mono-num font-semibold text-[#E5C878]">{day.date}</p>
                      <p className="font-mono-num">{formatCurrency(day.revenue)} · {day.appointments} citas</p>
                    </div>
                  )}
                  <div className="w-full flex items-end justify-center gap-1 h-44">
                    <div
                      style={{ height: `${revHeight}px` }}
                      className="w-2 sm:w-3 bg-[#111111] group-hover:bg-neutral-700 rounded-t-sm transition-all"
                    />
                    <div
                      style={{ height: `${apptHeight}px` }}
                      className="w-1.5 sm:w-2 bg-[#C9A24D] group-hover:bg-[#9A7209] rounded-t-sm transition-all"
                    />
                  </div>
                  <span className="mt-2 text-[10px] font-mono-num text-neutral-500">
                    {day.date.slice(8, 10)}/{day.date.slice(5, 7)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Services */}
        <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              Servicios Más Solicitados
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Demanda acumulada sin cancelaciones
            </p>

            <div className="mt-5 space-y-4">
              {topServices.length === 0 ? (
                <p className="text-xs text-neutral-500 py-8 text-center">
                  Aún no hay servicios registrados en citas activas.
                </p>
              ) : (
                topServices.map((svc, idx) => {
                  const maxCount = Math.max(1, topServices[0]?.count ?? 1);
                  const pct = Math.round((svc.count / maxCount) * 100);
                  return (
                    <div key={svc.serviceName} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-neutral-800 truncate pr-2">
                          0{idx + 1}. {svc.serviceName}
                        </span>
                        <span className="font-mono-num text-neutral-600 whitespace-nowrap">
                          {svc.count} · {formatCurrency(svc.revenue)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-neutral-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#C9A24D] rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('servicios')}
            className="mt-6 w-full py-2 px-3 text-xs font-medium text-neutral-700 hover:text-neutral-900 border border-neutral-200 hover:border-neutral-300 rounded-lg transition-colors"
          >
            Administrar Catálogo de Servicios
          </button>
        </div>
      </div>

      {/* Upcoming Appointments Table */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Próximas Citas</h2>
            <p className="text-xs text-neutral-500">
              Haz clic en cualquier cita para abrir su seguimiento de atención
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('citas')}
            className="text-xs font-medium text-[#9A7209] hover:underline whitespace-nowrap"
          >
            Ver agenda completa
          </button>
        </div>

        {upcomingAppointments.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-neutral-600">
              No hay citas próximas programadas desde {selectedDate}.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('citas')}
              className="px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-neutral-800 transition-colors"
            >
              Registrar Primera Cita
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <th className="py-2.5 px-4">Código</th>
                  <th className="py-2.5 px-4">Fecha y Hora</th>
                  <th className="py-2.5 px-4">Cliente</th>
                  <th className="py-2.5 px-4">Barbero</th>
                  <th className="py-2.5 px-4">Servicios</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {upcomingAppointments.map((appt) => (
                  <tr
                    key={appt.id}
                    onClick={() => onOpenAppointment(appt)}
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
                      <p className="text-[11px] text-neutral-500 font-mono-num">{appt.client?.phone}</p>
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
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-neutral-900 whitespace-nowrap">
                      {formatCurrency(appt.totalPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
