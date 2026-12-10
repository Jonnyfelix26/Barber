import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CalendarClock, Edit3, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/apiClient.ts';
import { DAY_NAMES_ES, type BarberItem, type ScheduleItem, type UserProfile } from '../types/barberia.ts';
import { AvatarWithFallback } from './AvatarWithFallback.tsx';

interface Props {
  user: UserProfile;
  onRefreshCatalog: () => void;
}

const PRESET_PORTRAITS = [
  { label: 'Retrato Clásico', url: '/src/assets/images/barber_carlos_portrait_1796936050602.jpg' },
  { label: 'Retrato Fade', url: '/src/assets/images/barber_mateo_portrait_1796936052266.jpg' },
  { label: 'Retrato Ejecutivo', url: '/src/assets/images/barber_luciano_portrait_1796936050088.jpg' },
];

async function processImageFile(
  file: File,
): Promise<{ mimeType: string; base64: string; previewObjectUrl: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Selecciona una imagen en formato JPG, PNG o WEBP.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('La imagen seleccionada supera el máximo permitido (8 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
      imageEl.src = objectUrl;
    });

    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo procesar la imagen en el navegador.');
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(outputMime, 0.86);
    const base64 = dataUrl.split(',')[1] ?? '';

    return {
      mimeType: outputMime,
      base64,
      previewObjectUrl: objectUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function BarbersView({ user, onRefreshCatalog }: Props) {
  const [barbers, setBarbers] = useState<BarberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Barber Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BarberItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState(PRESET_PORTRAITS[0]!.url);
  const [photoUpload, setPhotoUpload] = useState<{ mimeType: string; base64: string } | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [createLogin, setCreateLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Schedule Editor Modal
  const [scheduleBarber, setScheduleBarber] = useState<BarberItem | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleItem[]>([]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  async function loadBarbers() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ barbers: BarberItem[] }>('/api/barbers');
      setBarbers(res.barbers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar barberos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBarbers();
  }, []);

  function clearUploadedPhoto() {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoPreviewUrl(null);
    setPhotoUpload(null);
    setFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function openNewBarber() {
    clearUploadedPhoto();
    setError(null);
    setEditing(null);
    setFullName('');
    setPhone('');
    setSpecialty('');
    setBio('');
    setPhotoUrl(PRESET_PORTRAITS[0]!.url);
    setCreateLogin(true);
    setEmail('');
    setPassword('');
    setModalOpen(true);
  }

  function openEditBarber(b: BarberItem) {
    clearUploadedPhoto();
    setError(null);
    setEditing(b);
    setFullName(b.fullName);
    setPhone(b.phone);
    setSpecialty(b.specialty);
    setBio(b.bio ?? '');
    setPhotoUrl(b.photoUrl || PRESET_PORTRAITS[0]!.url);
    setCreateLogin(false);
    setModalOpen(true);
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const processed = await processImageFile(file);
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      setPhotoUpload({ mimeType: processed.mimeType, base64: processed.base64 });
      setPhotoPreviewUrl(processed.previewObjectUrl);
      setFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar la imagen.');
    }
  }

  function openScheduleEditor(b: BarberItem) {
    setError(null);
    const fullWeek: ScheduleItem[] = Array.from({ length: 7 }, (_, day) => {
      const existing = b.schedules.find((s) => s.dayOfWeek === day);
      return (
        existing ?? {
          dayOfWeek: day,
          startTime: day === 0 ? '10:00' : '09:00',
          endTime: day === 0 ? '15:00' : '20:00',
          isAvailable: day !== 0,
        }
      );
    });
    setScheduleBarber(b);
    setScheduleDraft(fullWeek);
  }

  async function handleSaveBarber(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiFetch(`/api/barbers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName,
            phone,
            specialty,
            bio,
            ...(photoUpload ? { photoUpload } : { photoUrl }),
          }),
        });
      } else {
        await apiFetch('/api/barbers', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            phone,
            specialty,
            bio,
            ...(photoUpload ? { photoUpload } : { photoUrl }),
            ...(createLogin ? { email, password } : {}),
          }),
        });
      }
      clearUploadedPhoto();
      setModalOpen(false);
      await loadBarbers();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el barbero.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleBarberActive(b: BarberItem) {
    try {
      await apiFetch(`/api/barbers/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !b.isActive }),
      });
      await loadBarbers();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar estado.');
    }
  }

  async function handleSaveSchedules(e: FormEvent) {
    e.preventDefault();
    if (!scheduleBarber) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/barbers/${scheduleBarber.id}/schedules`, {
        method: 'PUT',
        body: JSON.stringify({ schedules: scheduleDraft }),
      });
      setScheduleBarber(null);
      await loadBarbers();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar horarios.');
    } finally {
      setSaving(false);
    }
  }

  const isAdmin = user.role === 'admin';
  const activePreviewSrc = photoPreviewUrl || photoUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-neutral-900">
            Equipo de Barberos y Horarios
          </h1>
          <p className="text-sm text-neutral-500 mt-0.5">
            Especialidades, disponibilidad semanal, acceso de agenda y estado laboral
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNewBarber}
            className="px-4 py-2.5 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 text-[#C9A24D]" />
            Registrar Barbero
          </button>
        )}
      </div>

      {error && !modalOpen && !scheduleBarber && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          {error}
        </div>
      )}

      {loading && barbers.length === 0 ? (
        <div className="p-10 text-center text-xs text-neutral-500">Cargando barberos...</div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {barbers.map((b) => {
            const activeDays = b.schedules.filter((s) => s.isAvailable);
            const canEditSchedule = isAdmin || user.barberId === b.id;

            return (
              <div
                key={b.id}
                className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <AvatarWithFallback src={b.photoUrl} name={b.fullName} sizeClass="w-14 h-14" />
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-neutral-900 truncate">
                          {b.fullName}
                        </h2>
                        <p className="text-xs text-[#9A7209] font-medium truncate">
                          {b.specialty}
                        </p>
                        <p className="text-xs font-mono-num text-neutral-500 mt-0.5">
                          {b.phone}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap ${
                        b.isActive
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-neutral-100 text-neutral-600 border-neutral-300'
                      }`}
                    >
                      {b.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>

                  {b.bio && <p className="text-xs text-neutral-600 leading-relaxed">{b.bio}</p>}

                  <div className="pt-3 border-t border-neutral-100 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-500">Días disponibles</span>
                      <span className="font-medium text-neutral-900">
                        {activeDays.length} días / semana
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-num text-neutral-700">
                      {activeDays.map((d) => (
                        <span
                          key={d.dayOfWeek}
                          className="px-2 py-0.5 bg-neutral-50 border border-neutral-200 rounded"
                        >
                          {DAY_NAMES_ES[d.dayOfWeek]?.slice(0, 3)} {d.startTime}–{d.endTime}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-num text-neutral-500">
                    {b.stats?.completed ?? 0} atenciones completadas
                  </span>
                  <div className="flex items-center gap-1.5">
                    {canEditSchedule && (
                      <button
                        type="button"
                        onClick={() => openScheduleEditor(b)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#FBF7EC] border border-[#C9A24D]/50 text-neutral-900 rounded-lg hover:bg-[#f4ebd2] flex items-center gap-1 whitespace-nowrap"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-[#9A7209]" />
                        Horarios
                      </button>
                    )}
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditBarber(b)}
                          aria-label={`Editar ${b.fullName}`}
                          className="p-1.5 text-neutral-600 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleBarberActive(b)}
                          className="px-2.5 py-1.5 text-[11px] font-medium border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                        >
                          {b.isActive ? 'Desactivar' : 'Activar'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create/Edit Barber (Scroll-safe with Real Image Upload) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between shrink-0">
              <h2 className="font-display text-2xl font-semibold">
                {editing ? 'Editar Barbero' : 'Registrar Barbero'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  clearUploadedPhoto();
                  setModalOpen(false);
                }}
                aria-label="Cerrar modal"
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBarber} className="flex flex-col flex-1 min-h-0">
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                    {error}
                  </div>
                )}

                {/* Real Image File Uploader */}
                <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl space-y-3">
                  <label className="block text-xs font-semibold text-neutral-900">
                    Fotografía del Barbero
                  </label>
                  <div className="flex items-center gap-4">
                    <AvatarWithFallback
                      src={activePreviewSrc}
                      name={fullName || 'Barbero'}
                      sizeClass="w-16 h-16"
                    />
                    <div className="flex-1 space-y-2 min-w-0">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="hidden"
                        id="barber-photo-upload"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="barber-photo-upload"
                          className="cursor-pointer px-3.5 py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-2"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-[#C9A24D]" />
                          {photoUpload ? 'Cambiar imagen' : 'Subir foto desde dispositivo'}
                        </label>
                        {photoUpload && (
                          <button
                            type="button"
                            onClick={clearUploadedPhoto}
                            className="px-2.5 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Quitar
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 truncate">
                        {fileName
                          ? `Archivo cargado: ${fileName}`
                          : 'Formatos permitidos: JPG, PNG o WEBP (se optimiza automáticamente).'}
                      </p>
                    </div>
                  </div>

                  {!photoUpload && (
                    <div className="pt-2 border-t border-neutral-200">
                      <p className="text-[11px] text-neutral-500 mb-1.5">
                        O elige un retrato predeterminado si aún no cuentas con fotografía:
                      </p>
                      <div className="flex gap-2">
                        {PRESET_PORTRAITS.map((p) => (
                          <button
                            key={p.url}
                            type="button"
                            onClick={() => setPhotoUrl(p.url)}
                            title={p.label}
                            className={`p-0.5 rounded-lg border transition-all ${
                              photoUrl === p.url
                                ? 'border-[#C9A24D] ring-2 ring-[#C9A24D]/40'
                                : 'border-neutral-200 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img src={p.url} alt={p.label} className="w-10 h-10 rounded object-cover" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Nombre completo *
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
                      Celular *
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
                      Especialidad *
                    </label>
                    <input
                      type="text"
                      required
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="Ej. Fade & Perfilado"
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Reseña breve
                  </label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-lg"
                  />
                </div>

                {!editing && (
                  <div className="p-3.5 bg-neutral-50 border border-neutral-200 rounded-xl space-y-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-neutral-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createLogin}
                        onChange={(e) => setCreateLogin(e.target.checked)}
                      />
                      Crear usuario de acceso para su agenda personal
                    </label>
                    {createLogin && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Correo de acceso *"
                          className="px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Contraseña (mín. 8 car.) *"
                          className="px-3 py-2 text-xs bg-white border border-neutral-300 rounded-lg"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 bg-neutral-50 border-t border-neutral-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    clearUploadedPhoto();
                    setModalOpen(false);
                  }}
                  className="px-4 py-2 text-xs text-neutral-600 hover:text-neutral-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar Barbero'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: 7-Day Schedule Editor (Fixed Header/Footer + Scrollable Body) */}
      {scheduleBarber && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#111111] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display text-2xl font-semibold leading-tight">
                  Horarios de Trabajo
                </h2>
                <p className="text-xs text-[#E5C878] mt-0.5">{scheduleBarber.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleBarber(null)}
                aria-label="Cerrar editor de horarios"
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSchedules} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 sm:p-6 space-y-2.5 overflow-y-auto flex-1">
                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                    {error}
                  </div>
                )}

                {scheduleDraft.map((item, idx) => (
                  <div
                    key={item.dayOfWeek}
                    className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 border rounded-lg text-xs transition-colors ${
                      item.isAvailable
                        ? 'bg-white border-neutral-200'
                        : 'bg-neutral-50 border-neutral-200/80'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-[130px] font-medium text-neutral-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.isAvailable}
                        onChange={(e) => {
                          const next = [...scheduleDraft];
                          next[idx] = { ...item, isAvailable: e.target.checked };
                          setScheduleDraft(next);
                        }}
                        className="accent-[#111111] w-4 h-4 rounded"
                      />
                      <span>{DAY_NAMES_ES[item.dayOfWeek]}</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        disabled={!item.isAvailable}
                        value={item.startTime}
                        onChange={(e) => {
                          const next = [...scheduleDraft];
                          next[idx] = { ...item, startTime: e.target.value };
                          setScheduleDraft(next);
                        }}
                        className="px-2.5 py-1.5 font-mono-num border border-neutral-300 rounded-md disabled:bg-neutral-100 disabled:text-neutral-400"
                      />
                      <span className="text-neutral-400">a</span>
                      <input
                        type="time"
                        disabled={!item.isAvailable}
                        value={item.endTime}
                        onChange={(e) => {
                          const next = [...scheduleDraft];
                          next[idx] = { ...item, endTime: e.target.value };
                          setScheduleDraft(next);
                        }}
                        className="px-2.5 py-1.5 font-mono-num border border-neutral-300 rounded-md disabled:bg-neutral-100 disabled:text-neutral-400"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-6 py-3.5 bg-neutral-50 border-t border-neutral-200 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setScheduleBarber(null)}
                  className="px-4 py-2 text-xs text-neutral-600 hover:text-neutral-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs font-medium rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar Horarios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
