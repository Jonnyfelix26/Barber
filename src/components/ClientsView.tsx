import { useEffect, useState, type FormEvent } from 'react';
import { Edit3, Plus, Search, User, X } from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/apiClient.ts';
import type { ClientItem } from '../types/barberia.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

export function ClientsView() {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedClient, setSelectedClient] = useState<ClientItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClientItem | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [preferences, setPreferences] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadClients(q: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ clients: ClientItem[] }>(
        `/api/clients${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`,
      );
      setClients(res.clients);
      if (selectedClient) {
        const refreshed = res.clients.find((c) => c.id === selectedClient.id) ?? null;
        setSelectedClient(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar clientes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadClients(search);
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function openNew() {
    setEditing(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setPreferences('');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(client: ClientItem) {
    setEditing(client);
    setFullName(client.fullName);
    setPhone(client.phone);
    setEmail(client.email ?? '');
    setPreferences(client.preferences ?? '');
    setNotes(client.notes ?? '');
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiFetch(`/api/clients/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ fullName, phone, email, preferences, notes }),
        });
      } else {
        await apiFetch('/api/clients', {
          method: 'POST',
          body: JSON.stringify({ fullName, phone, email, preferences, notes }),
        });
      }
      setModalOpen(false);
      await loadClients(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Gestión de Clientes
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Directorio de clientes, historial de visitas, gasto acumulado y preferencias de corte
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 text-[#C9A24D]" />
          Registrar Cliente
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente por nombre o número de celular..."
            className="w-full pl-9 pr-4 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C9A24D]"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Clients Table */}
        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-xl overflow-hidden">
          {loading && clients.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">Cargando clientes...</div>
          ) : clients.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm text-neutral-600">No hay clientes registrados que coincidan.</p>
              <button
                type="button"
                onClick={openNew}
                className="px-4 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg"
              >
                Registrar Primer Cliente
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                    <th className="py-2.5 px-4">Cliente</th>
                    <th className="py-2.5 px-4">Celular</th>
                    <th className="py-2.5 px-4 text-right">Visitas</th>
                    <th className="py-2.5 px-4 text-right">Total Gastado</th>
                    <th className="py-2.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {clients.map((c) => {
                    const isSelected = selectedClient?.id === c.id;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedClient(c)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#FBF7EC]' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-semibold text-neutral-900">{c.fullName}</p>
                          <p className="text-[11px] text-neutral-500">{c.email || 'Sin correo'}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-num text-neutral-700 whitespace-nowrap">
                          {c.phone}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-neutral-800">
                          {c.visitCount} / {c.totalAppointments}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-neutral-900 whitespace-nowrap">
                          {formatCurrency(c.totalSpent)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(c);
                            }}
                            aria-label={`Editar ${c.fullName}`}
                            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-md hover:bg-neutral-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Client Detail & Visit History */}
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl p-5 sm:p-6">
          {!selectedClient ? (
            <div className="py-16 text-center space-y-2 text-neutral-500">
              <User className="w-8 h-8 mx-auto text-neutral-300" />
              <p className="text-xs">
                Selecciona un cliente de la lista para ver su historial completo, preferencias y total gastado.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-neutral-900">
                    {selectedClient.fullName}
                  </h2>
                  <p className="text-xs font-mono-num text-neutral-600 mt-0.5">
                    {selectedClient.phone}
                    {selectedClient.email ? ` · ${selectedClient.email}` : ''}
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1">
                    Registrado el {new Date(selectedClient.createdAt).toLocaleDateString('es-PE')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(selectedClient)}
                  className="px-3 py-1.5 text-xs font-medium border border-neutral-300 rounded-lg hover:bg-neutral-50"
                >
                  Editar
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200">
                  <p className="text-[11px] text-neutral-500">Visitas</p>
                  <p className="text-lg font-mono-num font-semibold text-neutral-900">
                    {selectedClient.visitCount}
                  </p>
                </div>
                <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200">
                  <p className="text-[11px] text-neutral-500">Total gastado</p>
                  <p className="text-lg font-mono-num font-semibold text-[#9A7209]">
                    {formatCurrency(selectedClient.totalSpent)}
                  </p>
                </div>
                <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200">
                  <p className="text-[11px] text-neutral-500">Último barbero</p>
                  <p className="text-xs font-semibold text-neutral-900 truncate mt-1">
                    {selectedClient.lastBarberName || '—'}
                  </p>
                </div>
              </div>

              {(selectedClient.preferences || selectedClient.notes) && (
                <div className="p-3.5 bg-[#FBF7EC] border border-[#C9A24D]/40 rounded-lg space-y-1.5 text-xs">
                  {selectedClient.preferences && (
                    <p>
                      <span className="font-semibold text-neutral-900">Preferencias: </span>
                      <span className="text-neutral-700">{selectedClient.preferences}</span>
                    </p>
                  )}
                  {selectedClient.notes && (
                    <p>
                      <span className="font-semibold text-neutral-900">Observaciones: </span>
                      <span className="text-neutral-700">{selectedClient.notes}</span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-neutral-900 mb-2.5">
                  Historial de Visitas y Servicios
                </h3>
                {!selectedClient.history || selectedClient.history.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-4 text-center border border-dashed border-neutral-200 rounded-lg">
                    Aún no registra citas en la barbería.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {selectedClient.history.map((h) => (
                      <div
                        key={h.id}
                        className="p-3 border border-neutral-200 rounded-lg text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num font-semibold text-neutral-900">
                            {h.date} · {h.startTime}
                          </span>
                          <StatusIndicator status={h.status} />
                        </div>
                        <p className="text-neutral-700">
                          {h.services.join(', ')}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-neutral-500">
                          <span>Atendido por: {h.barberName}</span>
                          <span className="font-mono-num font-medium text-neutral-900">
                            {formatCurrency(h.totalPrice)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Create/Edit Client */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">
                {editing ? 'Editar Cliente' : 'Registrar Cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-neutral-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Nombres y apellidos *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Número de celular *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Correo electrónico (opcional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Preferencias de estilo / corte
                </label>
                <input
                  type="text"
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                  placeholder="Ej. Mid fade con navaja, barba perfilada al 2"
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas adicionales sobre el cliente..."
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs text-neutral-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#111111] text-white text-xs font-medium rounded-lg hover:bg-neutral-800"
                >
                  {saving ? 'Guardando...' : 'Guardar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
