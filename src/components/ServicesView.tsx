import { useEffect, useState, type FormEvent } from 'react';
import { Edit3, Plus, Scissors, X } from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/apiClient.ts';
import type { ServiceItem, UserProfile } from '../types/barberia.ts';

interface Props {
  user: UserProfile;
  onRefreshCatalog: () => void;
}

export function ServicesView({ user, onRefreshCatalog }: Props) {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('35.00');
  const [durationMinutes, setDurationMinutes] = useState('40');
  const [saving, setSaving] = useState(false);

  async function loadServices() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ services: ServiceItem[] }>('/api/services');
      setServices(res.services);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar servicios.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadServices();
  }, []);

  function openNew() {
    setEditing(null);
    setName('');
    setDescription('');
    setPrice('35.00');
    setDurationMinutes('40');
    setModalOpen(true);
  }

  function openEdit(s: ServiceItem) {
    setEditing(s);
    setName(s.name);
    setDescription(s.description);
    setPrice(String(s.price));
    setDurationMinutes(String(s.durationMinutes));
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        description,
        price: Number(price),
        durationMinutes: Number(durationMinutes),
      };
      if (editing) {
        await apiFetch(`/api/services/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/services', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadServices();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el servicio.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(s: ServiceItem) {
    try {
      await apiFetch(`/api/services/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !s.isActive }),
      });
      await loadServices();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar estado.');
    }
  }

  const isAdmin = user.role === 'admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Catálogo de Servicios
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Tarifas, duración estimada y disponibilidad de servicios de la barbería
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNew}
            className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 text-[#C9A24D]" />
            Nuevo Servicio
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        {loading && services.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">Cargando servicios...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <th className="py-3 px-4">Servicio</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4 text-right">Duración</th>
                  <th className="py-3 px-4 text-right">Precio</th>
                  <th className="py-3 px-4">Estado</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {services.map((svc) => (
                  <tr key={svc.id} className="hover:bg-neutral-50 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-neutral-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <Scissors className="w-3.5 h-3.5 text-[#9A7209]" />
                        {svc.name}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-neutral-600 max-w-md">{svc.description}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-neutral-700 whitespace-nowrap">
                      {svc.durationMinutes} min
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-neutral-900 whitespace-nowrap">
                      {formatCurrency(svc.price)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded border ${
                          svc.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                        }`}
                      >
                        {svc.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(svc)}
                            className="p-1.5 border border-neutral-200 rounded-md hover:bg-neutral-100 text-neutral-700"
                            aria-label={`Editar ${svc.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(svc)}
                            className="px-2.5 py-1 text-[11px] font-medium border border-neutral-200 rounded-md hover:bg-neutral-100"
                          >
                            {svc.isActive ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      </td>
                    )}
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
              <h2 className="font-display text-2xl font-semibold">
                {editing ? 'Editar Servicio' : 'Nuevo Servicio'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-neutral-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Nombre del servicio *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Corte Degradado + Mascarilla"
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Descripción *</label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Precio (S/) *</label>
                  <input
                    type="number"
                    step="0.50"
                    min="1"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Duración (min) *</label>
                  <input
                    type="number"
                    min="10"
                    max="300"
                    step="5"
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-neutral-300 rounded-lg"
                  />
                </div>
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
                  {saving ? 'Guardando...' : 'Guardar Servicio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
