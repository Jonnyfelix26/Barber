import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Scissors,
  Shield,
  Sparkles,
  Users,
  UserSquare2,
  X,
} from 'lucide-react';
import { apiFetch, clearMemoryAuthToken } from './lib/apiClient.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import type { AppointmentItem, BarberItem, ServiceItem, UserProfile } from './types/barberia.ts';
import { AuthPortal } from './components/AuthPortal.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { AppointmentsView } from './components/AppointmentsView.tsx';
import { AppointmentTrackingDrawer } from './components/AppointmentTrackingDrawer.tsx';
import { ClientsView } from './components/ClientsView.tsx';
import { BarbersView } from './components/BarbersView.tsx';
import { ServicesView } from './components/ServicesView.tsx';
import { PaymentsReportsView } from './components/PaymentsReportsView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { UsersView } from './components/UsersView.tsx';
import { ClientPortalView } from './components/ClientPortalView.tsx';

type NavTab =
  | 'dashboard'
  | 'citas'
  | 'clientes'
  | 'barberos'
  | 'servicios'
  | 'pagos'
  | 'notificaciones'
  | 'usuarios'
  | 'portal_cliente';

const ROLE_DISPLAY: Record<UserProfile['role'], string> = {
  admin: 'Administrador',
  barbero: 'Barbero',
  cliente: 'Cliente',
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [barbers, setBarbers] = useState<BarberItem[]>([]);
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentItem | null>(null);
  const [editTarget, setEditTarget] = useState<AppointmentItem | null>(null);
  const [statusFilterRequest, setStatusFilterRequest] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Restore Firebase Google session if present
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && !user) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/auth/google-sync', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
          });
          if (res.ok) {
            const data = await res.json();
            setUser(data.user);
            setActiveTab(data.user.role === 'cliente' ? 'portal_cliente' : 'dashboard');
          }
        } catch (err) {
          console.error('Session restore failed:', err);
        }
      }
      setBooting(false);
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadCatalog() {
    if (!user) return;
    try {
      const [svcRes, barbRes] = await Promise.all([
        apiFetch<{ services: ServiceItem[] }>('/api/services'),
        apiFetch<{ barbers: BarberItem[] }>('/api/barbers'),
      ]);
      setServices(svcRes.services);
      setBarbers(barbRes.barbers);
    } catch (err) {
      console.error('Failed to load catalog:', err);
    }
  }

  useEffect(() => {
    if (user) {
      loadCatalog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!user || user.role === 'cliente') {
      setPendingCount(0);
      return;
    }
    let active = true;
    const fetchPending = () => {
      apiFetch<{ pendingCount: number }>('/api/appointments/pending-count')
        .then((res) => {
          if (active) setPendingCount(res.pendingCount);
        })
        .catch(() => {
          // Ignore transient polling error
        });
    };
    fetchPending();
    const timer = setInterval(fetchPending, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, refreshTrigger]);

  function handleAuthenticated(authenticatedUser: UserProfile) {
    setUser(authenticatedUser);
    setActiveTab(authenticatedUser.role === 'cliente' ? 'portal_cliente' : 'dashboard');
  }

  async function handleLogout() {
    clearMemoryAuthToken();
    try {
      await logOutFirebase();
    } catch {
      // Ignore if signed in via local JWT
    }
    setUser(null);
    setSelectedAppointment(null);
    setMobileMenuOpen(false);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#0B0B0C] text-white flex flex-col items-center justify-center gap-3">
        <Scissors className="w-8 h-8 text-[#C9A24D] animate-pulse" />
        <p className="font-display text-2xl tracking-wide">Aurelia Barbería</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPortal onAuthenticated={handleAuthenticated} />;
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    roles: UserProfile['role'][];
  }> = [
    { id: 'portal_cliente', label: 'Reservar y Mis Citas', icon: CalendarDays, roles: ['cliente'] },
    { id: 'dashboard', label: 'Panel Principal', icon: LayoutDashboard, roles: ['admin', 'barbero'] },
    { id: 'citas', label: 'Citas y Agenda', icon: CalendarDays, roles: ['admin', 'barbero'] },
    { id: 'clientes', label: 'Clientes', icon: Users, roles: ['admin', 'barbero'] },
    { id: 'barberos', label: 'Barberos y Horarios', icon: UserSquare2, roles: ['admin', 'barbero'] },
    { id: 'servicios', label: 'Servicios', icon: Sparkles, roles: ['admin', 'barbero', 'cliente'] },
    { id: 'pagos', label: 'Pagos y Reportes', icon: CreditCard, roles: ['admin', 'barbero'] },
    { id: 'notificaciones', label: 'WhatsApp', icon: MessageSquare, roles: ['admin', 'barbero'] },
    { id: 'usuarios', label: 'Usuarios y Roles', icon: Shield, roles: ['admin'] },
  ];

  const allowedNav = navItems.filter((item) => item.roles.includes(user.role));
  const currentTabMeta = allowedNav.find((i) => i.id === activeTab) ?? allowedNav[0];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111111] flex">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0B0B0C] text-white flex flex-col justify-between border-r border-white/10 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#C9A24D] text-[#0B0B0C] flex items-center justify-center shrink-0">
                <Scissors className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="font-display text-xl font-semibold tracking-wide text-white block leading-none">
                  Aurelia
                </span>
                <span className="text-[11px] text-[#E5C878] block mt-0.5">
                  Gestión Barbería
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-neutral-400 hover:text-white"
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Nav Links */}
          <nav className="p-3 space-y-1">
            {allowedNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#C9A24D] text-[#0B0B0C] font-semibold'
                      : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0B0B0C]' : 'text-[#C9A24D]'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-[11px] text-[#E5C878] truncate">
              {ROLE_DISPLAY[user.role]} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-neutral-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="h-14 bg-white border-b border-neutral-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-neutral-700 hover:text-neutral-900"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-neutral-500 truncate">
              <span className="font-semibold text-neutral-900 whitespace-nowrap">Aurelia Barbería</span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{currentTabMeta?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role !== 'cliente' && pendingCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilterRequest('pendiente');
                  setActiveTab('citas');
                }}
                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 font-mono-num"
              >
                {pendingCount} pendiente{pendingCount > 1 ? 's' : ''} por confirmar
              </button>
            )}
            <span className="hidden sm:inline text-xs text-neutral-500">
              {ROLE_DISPLAY[user.role]} · {user.fullName}
            </span>
            {user.role !== 'cliente' ? (
              <button
                type="button"
                onClick={() => setActiveTab('citas')}
                className="px-3.5 py-1.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Agenda del Día
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('portal_cliente')}
                className="px-3.5 py-1.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Reservar Cita
              </button>
            )}
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'dashboard' && user.role !== 'cliente' && (
            <DashboardView
              user={user}
              onOpenAppointment={(appt) => setSelectedAppointment(appt)}
              onNavigate={(tab) => setActiveTab(tab as NavTab)}
            />
          )}

          {activeTab === 'citas' && user.role !== 'cliente' && (
            <AppointmentsView
              user={user}
              services={services}
              barbers={barbers}
              selectedAppointment={selectedAppointment}
              onSelectAppointment={(appt) => setSelectedAppointment(appt)}
              editTarget={editTarget}
              onClearEditTarget={() => setEditTarget(null)}
              statusFilterRequest={statusFilterRequest}
              onClearStatusFilterRequest={() => setStatusFilterRequest(null)}
              refreshTrigger={refreshTrigger}
              onRefresh={() => setRefreshTrigger((n) => n + 1)}
            />
          )}

          {activeTab === 'clientes' && user.role !== 'cliente' && <ClientsView />}

          {activeTab === 'barberos' && user.role !== 'cliente' && (
            <BarbersView user={user} onRefreshCatalog={loadCatalog} />
          )}

          {activeTab === 'servicios' && (
            <ServicesView user={user} onRefreshCatalog={loadCatalog} />
          )}

          {activeTab === 'pagos' && user.role !== 'cliente' && <PaymentsReportsView />}

          {activeTab === 'notificaciones' && user.role !== 'cliente' && <NotificationsView />}

          {activeTab === 'usuarios' && user.role === 'admin' && (
            <UsersView barbers={barbers} onRefreshCatalog={loadCatalog} />
          )}

          {activeTab === 'portal_cliente' && (
            <ClientPortalView
              user={user}
              services={services}
              barbers={barbers}
              onOpenAppointment={(appt) => setSelectedAppointment(appt)}
              refreshTrigger={refreshTrigger}
              onRefresh={() => setRefreshTrigger((n) => n + 1)}
            />
          )}
        </main>
      </div>

      {/* Global 7-Step Appointment Tracking Drawer */}
      {selectedAppointment && (
        <AppointmentTrackingDrawer
          appointment={selectedAppointment}
          user={user}
          barbers={barbers}
          onClose={() => setSelectedAppointment(null)}
          onUpdated={(updated) => {
            setSelectedAppointment(updated);
            setRefreshTrigger((n) => n + 1);
          }}
          onEditClick={(appt) => {
            setSelectedAppointment(null);
            setActiveTab('citas');
            setEditTarget(appt);
          }}
        />
      )}
    </div>
  );
}
