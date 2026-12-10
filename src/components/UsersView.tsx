import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Shield, X } from 'lucide-react';
import { apiFetch } from '../lib/apiClient.ts';
import type { AdminUserItem, AppRole, BarberItem } from '../types/barberia.ts';

interface Props {
  barbers: BarberItem[];
  onRefreshCatalog: () => void;
}

const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  barbero: 'Barbero',
  cliente: 'Cliente',
};

export function UsersView({ barbers, onRefreshCatalog }: Props) {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleName, setRoleName] = useState<AppRole>('barbero');
  const [linkBarberId, setLinkBarberId] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ users: AdminUserItem[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar usuarios.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          roleName,
          linkBarberId: roleName === 'barbero' && linkBarberId > 0 ? linkBarberId : undefined,
        }),
      });
      setModalOpen(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      await loadUsers();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(userId: number, nextRole: AppRole) {
    try {
      await apiFetch(`/api/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleName: nextRole }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
    }
  }

  async function handleToggleActive(u: AdminUserItem) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  }

  const unlinkedBarbers = barbers.filter((b) => !b.userId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Usuarios y Permisos
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Control de acceso basado en roles: Administrador, Barbero y Cliente
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#C9A24D]" />
          Crear Usuario
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        {loading && users.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">Cargando usuarios...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <th className="py-3 px-4">Usuario</th>
                  <th className="py-3 px-4">Correo</th>
                  <th className="py-3 px-4">Celular</th>
                  <th className="py-3 px-4">Rol</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-neutral-50">
                    <td className="py-3 px-4 font-semibold text-neutral-900">{u.fullName}</td>
                    <td className="py-3 px-4 text-neutral-600">{u.email}</td>
                    <td className="py-3 px-4 font-mono-num text-neutral-600">{u.phone || '—'}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.roleName}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as AppRole)}
                        className="px-2.5 py-1 text-xs bg-white border border-neutral-300 rounded-md"
                      >
                        {(['admin', 'barbero', 'cliente'] as AppRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded border ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                        }`}
                      >
                        {u.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="px-2.5 py-1 text-[11px] font-medium border border-neutral-200 rounded-md hover:bg-neutral-100"
                      >
                        {u.isActive ? 'Desactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#C9A24D]" />
                Nuevo Usuario
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-neutral-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Nombre completo *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Correo *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Celular</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Rol *</label>
                  <select
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value as AppRole)}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value="barbero">Barbero</option>
                    <option value="admin">Administrador</option>
                    <option value="cliente">Cliente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Contraseña (mín. 8) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>

              {roleName === 'barbero' && unlinkedBarbers.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Vincular con perfil de barbero existente (opcional)
                  </label>
                  <select
                    value={linkBarberId}
                    onChange={(e) => setLinkBarberId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                  >
                    <option value={0}>Crear nuevo perfil de barbero automáticamente</option>
                    {unlinkedBarbers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.fullName} — {b.specialty}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs text-neutral-600">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg"
                >
                  {saving ? 'Creando...' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
