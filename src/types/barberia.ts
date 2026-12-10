export type AppRole = 'admin' | 'barbero' | 'cliente';

export type AppointmentStatus =
  | 'pendiente'
  | 'confirmada'
  | 'en_atencion'
  | 'finalizada'
  | 'cancelada'
  | 'no_asistio';

export type PaymentMethod = 'efectivo' | 'yape' | 'plin' | 'transferencia';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AppRole;
  barberId: number | null;
  clientId: number | null;
}

export interface ServiceItem {
  id: number;
  name: string;
  description: string;
  price: number;
  durationMinutes: number;
  isActive: boolean;
}

export interface ScheduleItem {
  id?: number;
  barberId?: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isAvailable: boolean;
}

export interface BarberItem {
  id: number;
  userId: number | null;
  fullName: string;
  photoUrl: string | null;
  phone: string;
  specialty: string;
  bio: string | null;
  isActive: boolean;
  schedules: ScheduleItem[];
  stats?: {
    total: number;
    completed: number;
  };
}

export interface AppointmentServiceLine {
  id: number;
  appointmentId: number;
  serviceId: number;
  serviceName: string;
  price: number;
  durationMinutes: number;
  completed: boolean;
}

export interface PaymentRecord {
  id: number;
  appointmentId: number;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  appointmentCode?: string;
  appointmentDate?: string;
  barberName?: string;
  clientName?: string;
  clientPhone?: string;
}

export interface NotificationRecord {
  id: number;
  appointmentId: number;
  clientId: number;
  channel: string;
  recipientPhone: string;
  message: string;
  status: 'generado' | 'enviado';
  sentAt: string | null;
  createdAt: string;
  appointmentCode?: string;
  appointmentDate?: string;
  startTime?: string;
  clientName?: string;
}

export interface ClientItem {
  id: number;
  userId: number | null;
  fullName: string;
  phone: string;
  email: string | null;
  notes: string | null;
  preferences: string | null;
  createdAt: string;
  visitCount: number;
  totalAppointments: number;
  totalSpent: number;
  lastBarberName?: string | null;
  history?: Array<{
    id: number;
    code: string;
    date: string;
    startTime: string;
    status: AppointmentStatus;
    barberName: string;
    totalPrice: number;
    services: string[];
  }>;
}

export interface AppointmentItem {
  id: number;
  code: string;
  clientId: number;
  barberId: number;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  paidAmount: number;
  status: AppointmentStatus;
  confirmedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  servicesVerifiedAt: string | null;
  completedAt: string | null;
  notes: string | null;
  cancellationReason: string | null;
  createdAt: string;
  client: {
    id: number;
    fullName: string;
    phone: string;
    email: string | null;
  } | null;
  barber: {
    id: number;
    fullName: string;
    photoUrl: string | null;
    specialty: string;
  } | null;
  services: AppointmentServiceLine[];
  payments: PaymentRecord[];
  notifications: NotificationRecord[];
}

export interface DashboardData {
  summary: {
    totalToday: number;
    pendingCount: number;
    confirmedCount: number;
    inProgressCount: number;
    completedCount: number;
    cancelledCount: number;
    clientsCount: number;
    revenueToday: number;
  };
  topServices: Array<{
    serviceName: string;
    count: number;
    revenue: number;
  }>;
  upcomingAppointments: AppointmentItem[];
  dailySeries: Array<{
    date: string;
    appointments: number;
    revenue: number;
  }>;
}

export interface ReportsData {
  totals: {
    dailyRevenue: number;
    weeklyRevenue: number;
    monthlyRevenue: number;
  };
  byMethod: Array<{
    method: PaymentMethod;
    total: number;
    count: number;
  }>;
  topServices: Array<{
    serviceName: string;
    count: number;
    revenue: number;
  }>;
  barberPerformance: Array<{
    barberId: number;
    barberName: string;
    specialty: string;
    totalAppointments: number;
    completedAppointments: number;
    revenue: number;
  }>;
}

export interface AdminUserItem {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  roleName: AppRole;
  barberId: number | null;
}

export const DAY_NAMES_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  en_atencion: 'En atención',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
  no_asistio: 'No asistió',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
  transferencia: 'Transferencia',
};
