import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail, Phone, Scissors, ShieldCheck, User } from 'lucide-react';
import { apiFetch, formatCurrency, setMemoryAuthToken } from '../lib/apiClient.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { BarberItem, ServiceItem, UserProfile } from '../types/barberia.ts';

interface Props {
  onAuthenticated: (user: UserProfile) => void;
}

type AuthTab = 'login' | 'register' | 'bootstrap';

export function AuthPortal({ onAuthenticated }: Props) {
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [tab, setTab] = useState<AuthTab>('login');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [barbers, setBarbers] = useState<BarberItem[]>([]);

  // Form states
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ hasAdmin: boolean }>('/api/auth/status', {}, false),
      apiFetch<{ services: ServiceItem[]; barbers: BarberItem[] }>('/api/public/catalog', {}, false),
    ])
      .then(([statusData, catalogData]) => {
        if (!active) return;
        setHasAdmin(statusData.hasAdmin);
        if (!statusData.hasAdmin) {
          setTab('bootstrap');
        }
        setServices(catalogData.services.slice(0, 4));
        setBarbers(catalogData.barbers.slice(0, 3));
      })
      .catch((err) => {
        console.error('Failed to load initial catalog:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (tab === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          },
          false,
        );
        setMemoryAuthToken(res.token);
        onAuthenticated(res.user);
      } else if (tab === 'register') {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({ fullName, phone, email, password }),
          },
          false,
        );
        setMemoryAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>(
          '/api/auth/bootstrap-admin',
          {
            method: 'POST',
            body: JSON.stringify({ fullName, phone, email, password }),
          },
          false,
        );
        setMemoryAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la operación.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const response = await fetch('/api/auth/google-sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Error al sincronizar tu cuenta Google.');
      }
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.');
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0B0C] text-white grid lg:grid-cols-12 items-stretch">
      {/* Left Column: Luxury Editorial Showcase + Live Catalog */}
      <div className="lg:col-span-7 relative flex flex-col justify-between overflow-hidden min-h-[380px] lg:min-h-screen border-b lg:border-b-0 lg:border-r border-white/10">
        <img
          src="/src/assets/images/hero_barbershop_interior_1796936049509.jpg"
          alt="Interior minimalista de Aurelia Barbería en negro, mármol y detalles dorados"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B0B0C] via-[#0B0B0C]/75 to-[#0B0B0C]/40"
          aria-hidden="true"
        />

        {/* Top Wordmark */}
        <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#C9A24D] text-[#0B0B0C] flex items-center justify-center">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display text-2xl font-semibold tracking-wide text-white block leading-none">
                Aurelia Barbería
              </span>
              <span className="text-xs text-[#E5C878] tracking-wide">
                Gestión & Reservas
              </span>
            </div>
          </div>
          <span className="text-xs text-neutral-300 hidden sm:inline">
            Atención Lunes a Sábado · 09:00 – 20:00
          </span>
        </div>

        {/* Center Headline */}
        <div className="relative z-10 px-6 sm:px-10 py-8 max-w-2xl">
          <h1
            className="font-display text-4xl sm:text-5xl font-semibold text-white leading-[1.1] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Precisión en cada corte, orden absoluto en cada cita.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-neutral-300 leading-relaxed max-w-xl">
            Plataforma integral para administrar la agenda de barberos, controlar la atención paso a paso, registrar pagos y enviar recordatorios automáticos por WhatsApp.
          </p>
        </div>

        {/* Bottom Live Services & Barbers Strip */}
        <div className="relative z-10 p-6 sm:p-10 border-t border-white/10 bg-[#0B0B0C]/75 backdrop-blur-sm">
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <h2 className="text-xs font-semibold text-[#E5C878] mb-3">
                Servicios Destacados
              </h2>
              <div className="space-y-2">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex items-center justify-between text-xs border-b border-white/10 pb-1.5"
                  >
                    <span className="text-neutral-200 truncate pr-3">{svc.name}</span>
                    <span className="font-mono-num text-[#E5C878] whitespace-nowrap">
                      {formatCurrency(svc.price)} · {svc.durationMinutes} min
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-[#E5C878] mb-3">
                Especialistas Activos
              </h2>
              <div className="space-y-2.5">
                {barbers.map((b) => (
                  <div key={b.id} className="flex items-center gap-3">
                    <img
                      src={b.photoUrl || ''}
                      alt={b.fullName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-md object-cover border border-white/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">{b.fullName}</p>
                      <p className="text-[11px] text-neutral-400 truncate">{b.specialty}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Auth Card */}
      <div className="lg:col-span-5 bg-white text-[#111111] flex items-center justify-center p-6 sm:p-10 lg:p-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-display text-3xl font-semibold text-neutral-900">
              {tab === 'bootstrap'
                ? 'Configuración Inicial'
                : tab === 'register'
                  ? 'Crear Cuenta de Cliente'
                  : 'Acceso al Sistema'}
            </h2>
            <p className="mt-1.5 text-sm text-neutral-600">
              {tab === 'bootstrap'
                ? 'Registra la primera cuenta de Administrador para habilitar el control completo.'
                : tab === 'register'
                  ? 'Reserva citas en línea, elige tu barbero y consulta tu historial.'
                  : 'Ingresa con tu cuenta de administrador, barbero o cliente.'}
            </p>
          </div>

          {/* Segmented Mode Tabs */}
          <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg border border-neutral-200">
            {!hasAdmin && (
              <button
                type="button"
                onClick={() => {
                  setTab('bootstrap');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'bootstrap'
                    ? 'bg-[#111111] text-[#E5C878] shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Primer Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'login'
                  ? 'bg-white text-neutral-900 shadow-sm border border-neutral-200'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'register'
                  ? 'bg-white text-neutral-900 shadow-sm border border-neutral-200'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Soy Cliente Nuevo
            </button>
          </div>

          {!hasAdmin && tab === 'bootstrap' && (
            <div className="p-3.5 rounded-lg bg-[#FBF7EC] border border-[#D4AF37]/40 text-xs text-neutral-800 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#9A7209] shrink-0 mt-0.5" />
              <span>
                Base de datos lista. Crea aquí el primer usuario <strong>Administrador</strong> o inicia sesión con Google para asumir el rol automáticamente.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(tab === 'register' || tab === 'bootstrap') && (
              <>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Nombre completo
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. Sebastián Paredes"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D] focus:border-[#C9A24D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Número de celular (WhatsApp)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required={tab === 'register'}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej. +51 987 654 321"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D] focus:border-[#C9A24D]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@barberia.com"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D] focus:border-[#C9A24D]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Contraseña {tab !== 'login' && '(mínimo 8 caracteres)'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={tab === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D] focus:border-[#C9A24D]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#111111] hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Procesando...'
                  : tab === 'bootstrap'
                    ? 'Crear Administrador y Entrar'
                    : tab === 'register'
                      ? 'Crear Cuenta de Cliente'
                      : 'Iniciar Sesión'}
              </span>
              <ArrowRight className="w-4 h-4 text-[#C9A24D]" />
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-neutral-200" />
            <span className="shrink mx-3 text-xs text-neutral-400">o continúa con</span>
            <div className="flex-grow border-t border-neutral-200" />
          </div>

          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 bg-white hover:bg-neutral-50 border border-neutral-300 text-neutral-800 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4 text-[#9A7209]" />
            <span>{googleLoading ? 'Conectando...' : 'Continuar con Google'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
