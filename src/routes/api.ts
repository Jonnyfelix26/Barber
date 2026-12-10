import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointmentServices,
  appointments,
  barbers,
  clients,
  notifications,
  payments,
  roles,
  schedules,
  services,
  users,
} from '../db/schema.ts';
import { ensureBaseCatalog } from '../db/seed.ts';
import { hashPassword } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthRequest, type AppRole } from '../middleware/auth.ts';

export const apiRouter = express.Router();

const VALID_PAYMENT_METHODS = ['efectivo', 'yape', 'plin', 'transferencia'] as const;
const ACTIVE_APPOINTMENT_STATUSES = ['pendiente', 'confirmada', 'en_atencion', 'finalizada'] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getDayOfWeekFromDateStr(dateStr: string): number {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.getUTCDay();
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateString(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

class BusinessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function validateBarberSlot(
  barberId: number,
  appointmentDate: string,
  startTime: string,
  endTime: string,
  excludeAppointmentId?: number,
): Promise<void> {
  const barberRows = await db
    .select({ id: barbers.id, fullName: barbers.fullName, isActive: barbers.isActive })
    .from(barbers)
    .where(eq(barbers.id, barberId))
    .limit(1);

  const barber = barberRows[0];
  if (!barber || !barber.isActive) {
    throw new BusinessError(400, 'El barbero seleccionado no existe o no está activo.');
  }

  const dayOfWeek = getDayOfWeekFromDateStr(appointmentDate);
  const schedRows = await db
    .select()
    .from(schedules)
    .where(and(eq(schedules.barberId, barberId), eq(schedules.dayOfWeek, dayOfWeek)))
    .limit(1);

  const sched = schedRows[0];
  if (!sched || !sched.isAvailable) {
    throw new BusinessError(
      409,
      `${barber.fullName} no tiene disponibilidad laboral configurada para el día seleccionado.`,
    );
  }

  const reqStart = timeToMinutes(startTime);
  const reqEnd = timeToMinutes(endTime);
  const schedStart = timeToMinutes(sched.startTime);
  const schedEnd = timeToMinutes(sched.endTime);

  if (reqStart < schedStart || reqEnd > schedEnd) {
    throw new BusinessError(
      409,
      `El horario solicitado (${startTime} - ${endTime}) está fuera del turno de ${barber.fullName} (${sched.startTime} - ${sched.endTime}).`,
    );
  }

  const overlapConditions = [
    eq(appointments.barberId, barberId),
    eq(appointments.appointmentDate, appointmentDate),
    inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]),
  ];

  if (excludeAppointmentId !== undefined) {
    overlapConditions.push(ne(appointments.id, excludeAppointmentId));
  }

  const existing = await db
    .select({
      id: appointments.id,
      code: appointments.code,
      startTime: appointments.startTime,
      endTime: appointments.endTime,
    })
    .from(appointments)
    .where(and(...overlapConditions));

  for (const appt of existing) {
    const exStart = timeToMinutes(appt.startTime);
    const exEnd = timeToMinutes(appt.endTime);
    if (exStart < reqEnd && exEnd > reqStart) {
      throw new BusinessError(
        409,
        `Conflicto de horario: ${barber.fullName} ya tiene una cita (${appt.code}) de ${appt.startTime} a ${appt.endTime}.`,
      );
    }
  }
}

async function hydrateAppointments(appointmentRows: Array<typeof appointments.$inferSelect>) {
  if (appointmentRows.length === 0) return [];

  const apptIds = appointmentRows.map((a) => a.id);
  const clientIds = [...new Set(appointmentRows.map((a) => a.clientId))];
  const barberIds = [...new Set(appointmentRows.map((a) => a.barberId))];

  const [clientList, barberList, svcList, paymentList, notifList] = await Promise.all([
    db.select().from(clients).where(inArray(clients.id, clientIds)),
    db
      .select({
        id: barbers.id,
        fullName: barbers.fullName,
        photoUrl: barbers.photoUrl,
        specialty: barbers.specialty,
      })
      .from(barbers)
      .where(inArray(barbers.id, barberIds)),
    db.select().from(appointmentServices).where(inArray(appointmentServices.appointmentId, apptIds)),
    db.select().from(payments).where(inArray(payments.appointmentId, apptIds)),
    db
      .select()
      .from(notifications)
      .where(inArray(notifications.appointmentId, apptIds))
      .orderBy(desc(notifications.createdAt)),
  ]);

  const clientMap = new Map(clientList.map((c) => [c.id, c]));
  const barberMap = new Map(barberList.map((b) => [b.id, b]));

  return appointmentRows.map((appt) => {
    const svc = svcList.filter((s) => s.appointmentId === appt.id);
    const pmts = paymentList.filter((p) => p.appointmentId === appt.id);
    const notifs = notifList.filter((n) => n.appointmentId === appt.id);
    const paidAmount = pmts.reduce((acc, p) => acc + Number(p.amount), 0);

    return {
      ...appt,
      totalPrice: Number(appt.totalPrice),
      paidAmount,
      client: clientMap.get(appt.clientId) ?? null,
      barber: barberMap.get(appt.barberId) ?? null,
      services: svc.map((s) => ({ ...s, price: Number(s.price) })),
      payments: pmts.map((p) => ({ ...p, amount: Number(p.amount) })),
      notifications: notifs,
    };
  });
}

const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

function parseAndValidateImageUpload(photoUpload: unknown): {
  mimeType: string;
  base64: string;
} | null {
  if (!photoUpload || typeof photoUpload !== 'object') return null;
  const candidate = photoUpload as { mimeType?: unknown; base64?: unknown };
  if (typeof candidate.mimeType !== 'string' || typeof candidate.base64 !== 'string') {
    throw new BusinessError(400, 'Formato de imagen inválido.');
  }
  if (!ALLOWED_IMAGE_MIME.includes(candidate.mimeType as (typeof ALLOWED_IMAGE_MIME)[number])) {
    throw new BusinessError(400, 'Solo se permiten imágenes JPG, PNG o WEBP.');
  }

  const cleanBase64 = candidate.base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    throw new BusinessError(400, 'La imagen debe pesar máximo 2 MB.');
  }

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new BusinessError(400, 'El archivo seleccionado no es una imagen válida.');
  }

  return { mimeType: candidate.mimeType, base64: buffer.toString('base64') };
}

// ─── Public Catalog & Slot Availability ─────────────────────────────────────

apiRouter.get('/public/catalog', async (_req, res) => {
  try {
    await ensureBaseCatalog();
    const [activeServices, activeBarbers, allSchedules] = await Promise.all([
      db.select().from(services).where(eq(services.isActive, true)).orderBy(services.id),
      db
        .select({
          id: barbers.id,
          userId: barbers.userId,
          fullName: barbers.fullName,
          photoUrl: barbers.photoUrl,
          phone: barbers.phone,
          specialty: barbers.specialty,
          bio: barbers.bio,
          isActive: barbers.isActive,
        })
        .from(barbers)
        .where(eq(barbers.isActive, true))
        .orderBy(barbers.id),
      db.select().from(schedules).orderBy(schedules.dayOfWeek),
    ]);

    res.json({
      services: activeServices.map((s) => ({ ...s, price: Number(s.price) })),
      barbers: activeBarbers.map((b) => ({
        ...b,
        schedules: allSchedules.filter((sc) => sc.barberId === b.id),
      })),
    });
  } catch (error) {
    console.error('Public catalog failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo de servicios y barberos.' });
  }
});

apiRouter.get('/availability', async (req, res) => {
  try {
    await ensureBaseCatalog();
    const barberId = Number(req.query['barberId']);
    const date = String(req.query['date'] ?? '');
    const duration = Math.max(15, Math.min(240, Number(req.query['duration']) || 30));

    if (!Number.isInteger(barberId) || barberId <= 0 || !DATE_RE.test(date)) {
      res.status(400).json({ error: 'Parámetros de barbero o fecha inválidos.' });
      return;
    }

    const dayOfWeek = getDayOfWeekFromDateStr(date);
    const [sched] = await db
      .select()
      .from(schedules)
      .where(and(eq(schedules.barberId, barberId), eq(schedules.dayOfWeek, dayOfWeek)))
      .limit(1);

    if (!sched || !sched.isAvailable) {
      res.json({
        available: false,
        reason: 'El barbero no atiende en el día seleccionado.',
        slots: [],
      });
      return;
    }

    const existing = await db
      .select({ startTime: appointments.startTime, endTime: appointments.endTime })
      .from(appointments)
      .where(
        and(
          eq(appointments.barberId, barberId),
          eq(appointments.appointmentDate, date),
          inArray(appointments.status, [...ACTIVE_APPOINTMENT_STATUSES]),
        ),
      );

    const startMin = timeToMinutes(sched.startTime);
    const endMin = timeToMinutes(sched.endTime);
    const step = 30;
    const slots: Array<{ time: string; endTime: string; available: boolean }> = [];

    for (let t = startMin; t + duration <= endMin; t += step) {
      const slotEnd = t + duration;
      const conflict = existing.some((ap) => {
        const aStart = timeToMinutes(ap.startTime);
        const aEnd = timeToMinutes(ap.endTime);
        return aStart < slotEnd && aEnd > t;
      });
      slots.push({
        time: minutesToTime(t),
        endTime: minutesToTime(slotEnd),
        available: !conflict,
      });
    }

    res.json({
      available: true,
      schedule: { startTime: sched.startTime, endTime: sched.endTime },
      slots,
    });
  } catch (error) {
    console.error('Availability lookup failed:', error);
    res.status(500).json({ error: 'No se pudo consultar la disponibilidad.' });
  }
});

// ─── Dashboard ──────────────────────────────────────────────────────────────

apiRouter.get('/dashboard', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    await ensureBaseCatalog();
    const authUser = req.authUser!;
    const today = DATE_RE.test(String(req.query['date'] ?? ''))
      ? String(req.query['date'])
      : getTodayDateString();
    const start14 = shiftDateString(today, -13);

    const isBarber = authUser.role === 'barbero';
    if (isBarber && !authUser.barberId) {
      res.status(400).json({ error: 'Tu usuario barbero no tiene un perfil de barbero vinculado.' });
      return;
    }

    const apptScope = isBarber ? eq(appointments.barberId, authUser.barberId!) : undefined;

    const [todayRows, seriesRows, upcomingRows, clientCountRows] = await Promise.all([
      db
        .select()
        .from(appointments)
        .where(apptScope ? and(eq(appointments.appointmentDate, today), apptScope) : eq(appointments.appointmentDate, today)),
      db
        .select()
        .from(appointments)
        .where(
          apptScope
            ? and(gte(appointments.appointmentDate, start14), lte(appointments.appointmentDate, today), apptScope)
            : and(gte(appointments.appointmentDate, start14), lte(appointments.appointmentDate, today)),
        ),
      db
        .select()
        .from(appointments)
        .where(
          apptScope
            ? and(
                gte(appointments.appointmentDate, today),
                inArray(appointments.status, ['pendiente', 'confirmada', 'en_atencion']),
                apptScope,
              )
            : and(
                gte(appointments.appointmentDate, today),
                inArray(appointments.status, ['pendiente', 'confirmada', 'en_atencion']),
              ),
        )
        .orderBy(appointments.appointmentDate, appointments.startTime)
        .limit(8),
      db.select({ count: sql<number>`count(*)::int` }).from(clients),
    ]);

    const seriesApptIds = seriesRows.map((r) => r.id);
    const todayApptIds = todayRows.map((r) => r.id);

    const [seriesPayments, topServicesRaw] = await Promise.all([
      seriesApptIds.length > 0
        ? db.select().from(payments).where(inArray(payments.appointmentId, seriesApptIds))
        : Promise.resolve([]),
      db
        .select({
          serviceName: appointmentServices.serviceName,
          count: sql<number>`count(*)::int`,
          revenue: sql<string>`coalesce(sum(${appointmentServices.price}), 0)`,
        })
        .from(appointmentServices)
        .innerJoin(appointments, eq(appointmentServices.appointmentId, appointments.id))
        .where(
          apptScope
            ? and(ne(appointments.status, 'cancelada'), apptScope)
            : ne(appointments.status, 'cancelada'),
        )
        .groupBy(appointmentServices.serviceName)
        .orderBy(desc(sql`count(*)`))
        .limit(5),
    ]);

    const todayApptSet = new Set(todayApptIds);
    const revenueToday = seriesPayments
      .filter((p) => todayApptSet.has(p.appointmentId))
      .reduce((sum, p) => sum + Number(p.amount), 0);

    // Also calculate daily series across the 14-day window
    const paymentsByAppt = new Map<number, number>();
    for (const p of seriesPayments) {
      paymentsByAppt.set(p.appointmentId, (paymentsByAppt.get(p.appointmentId) ?? 0) + Number(p.amount));
    }

    const dailyMap = new Map<string, { date: string; appointments: number; revenue: number }>();
    for (let i = 0; i < 14; i++) {
      const d = shiftDateString(start14, i);
      dailyMap.set(d, { date: d, appointments: 0, revenue: 0 });
    }
    for (const ap of seriesRows) {
      const entry = dailyMap.get(ap.appointmentDate);
      if (entry && ap.status !== 'cancelada') {
        entry.appointments += 1;
        entry.revenue += paymentsByAppt.get(ap.id) ?? 0;
      }
    }

    const hydratedUpcoming = await hydrateAppointments(upcomingRows);

    res.json({
      summary: {
        totalToday: todayRows.length,
        pendingCount: todayRows.filter((a) => a.status === 'pendiente').length,
        confirmedCount: todayRows.filter((a) => a.status === 'confirmada').length,
        inProgressCount: todayRows.filter((a) => a.status === 'en_atencion').length,
        completedCount: todayRows.filter((a) => a.status === 'finalizada').length,
        cancelledCount: todayRows.filter((a) => a.status === 'cancelada' || a.status === 'no_asistio').length,
        clientsCount: clientCountRows[0]?.count ?? 0,
        revenueToday,
      },
      topServices: topServicesRaw.map((s) => ({
        serviceName: s.serviceName,
        count: s.count,
        revenue: Number(s.revenue),
      })),
      upcomingAppointments: hydratedUpcoming,
      dailySeries: Array.from(dailyMap.values()),
    });
  } catch (error) {
    console.error('Dashboard query failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el resumen del panel.' });
  }
});

// ─── Appointments ───────────────────────────────────────────────────────────

apiRouter.get(
  '/appointments/pending-count',
  requireAuth,
  requireRole('admin', 'barbero'),
  async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const scope =
        authUser.role === 'barbero' && authUser.barberId
          ? and(eq(appointments.status, 'pendiente'), eq(appointments.barberId, authUser.barberId))
          : eq(appointments.status, 'pendiente');

      const pendingRows = await db
        .select({
          id: appointments.id,
          code: appointments.code,
          appointmentDate: appointments.appointmentDate,
          startTime: appointments.startTime,
          createdAt: appointments.createdAt,
        })
        .from(appointments)
        .where(scope)
        .orderBy(desc(appointments.createdAt))
        .limit(5);

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(appointments)
        .where(scope);

      res.json({ pendingCount: count, latestPending: pendingRows });
    } catch (error) {
      console.error('Pending count failed:', error);
      res.status(500).json({ error: 'No se pudo consultar citas pendientes.' });
    }
  },
);

apiRouter.get('/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const conditions = [];

    if (authUser.role === 'barbero') {
      if (!authUser.barberId) {
        res.json({ appointments: [] });
        return;
      }
      conditions.push(eq(appointments.barberId, authUser.barberId));
    } else if (authUser.role === 'cliente') {
      if (!authUser.clientId) {
        res.json({ appointments: [] });
        return;
      }
      conditions.push(eq(appointments.clientId, authUser.clientId));
    }

    const date = String(req.query['date'] ?? '');
    const from = String(req.query['from'] ?? '');
    const to = String(req.query['to'] ?? '');
    const status = String(req.query['status'] ?? '');
    const barberId = Number(req.query['barberId']);

    if (DATE_RE.test(date)) conditions.push(eq(appointments.appointmentDate, date));
    if (DATE_RE.test(from)) conditions.push(gte(appointments.appointmentDate, from));
    if (DATE_RE.test(to)) conditions.push(lte(appointments.appointmentDate, to));
    if (status && status !== 'todos') conditions.push(eq(appointments.status, status));
    if (authUser.role === 'admin' && Number.isInteger(barberId) && barberId > 0) {
      conditions.push(eq(appointments.barberId, barberId));
    }

    const rows = await db
      .select()
      .from(appointments)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(appointments.appointmentDate), appointments.startTime);

    let hydrated = await hydrateAppointments(rows);

    const search = String(req.query['search'] ?? '').trim().toLowerCase();
    if (search) {
      hydrated = hydrated.filter(
        (a) =>
          a.code.toLowerCase().includes(search) ||
          a.client?.fullName.toLowerCase().includes(search) ||
          a.client?.phone.toLowerCase().includes(search) ||
          a.barber?.fullName.toLowerCase().includes(search),
      );
    }

    res.json({ appointments: hydrated });
  } catch (error) {
    console.error('List appointments failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las citas.' });
  }
});

apiRouter.post('/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const {
      clientId: reqClientId,
      clientName,
      clientPhone,
      clientEmail,
      barberId,
      serviceIds,
      appointmentDate,
      startTime,
      notes,
      initialStatus,
    } = req.body ?? {};

    if (!Number.isInteger(Number(barberId)) || Number(barberId) <= 0) {
      res.status(400).json({ error: 'Selecciona un barbero válido.' });
      return;
    }
    if (!DATE_RE.test(String(appointmentDate ?? ''))) {
      res.status(400).json({ error: 'Selecciona una fecha válida (YYYY-MM-DD).' });
      return;
    }
    if (!TIME_RE.test(String(startTime ?? ''))) {
      res.status(400).json({ error: 'Selecciona una hora de inicio válida (HH:MM).' });
      return;
    }
    if (!Array.isArray(serviceIds) || serviceIds.length === 0) {
      res.status(400).json({ error: 'Selecciona al menos un servicio.' });
      return;
    }

    const cleanServiceIds = serviceIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const chosenServices = await db
      .select()
      .from(services)
      .where(and(inArray(services.id, cleanServiceIds), eq(services.isActive, true)));

    if (chosenServices.length !== cleanServiceIds.length) {
      res.status(400).json({ error: 'Uno o más servicios seleccionados no están disponibles.' });
      return;
    }

    const totalDuration = chosenServices.reduce((acc, s) => acc + s.durationMinutes, 0);
    const totalPrice = chosenServices.reduce((acc, s) => acc + Number(s.price), 0);
    const startMin = timeToMinutes(startTime);
    const endTime = minutesToTime(startMin + totalDuration);

    await validateBarberSlot(Number(barberId), appointmentDate, startTime, endTime);

    let resolvedClientId: number;
    if (authUser.role === 'cliente') {
      if (!authUser.clientId) {
        const [newClient] = await db
          .insert(clients)
          .values({
            userId: authUser.id,
            fullName: authUser.fullName,
            phone: typeof clientPhone === 'string' && clientPhone.trim() ? clientPhone.trim() : authUser.phone || 'Pendiente',
            email: authUser.email,
          })
          .returning();
        resolvedClientId = newClient!.id;
      } else {
        resolvedClientId = authUser.clientId;
        if (typeof clientPhone === 'string' && clientPhone.trim().length >= 6) {
          await db
            .update(clients)
            .set({ phone: clientPhone.trim(), updatedAt: new Date() })
            .where(eq(clients.id, resolvedClientId));
        }
      }
    } else if (Number.isInteger(Number(reqClientId)) && Number(reqClientId) > 0) {
      const [foundClient] = await db
        .select({ id: clients.id })
        .from(clients)
        .where(eq(clients.id, Number(reqClientId)))
        .limit(1);
      if (!foundClient) {
        res.status(404).json({ error: 'El cliente seleccionado no existe.' });
        return;
      }
      resolvedClientId = foundClient.id;
    } else {
      if (typeof clientName !== 'string' || clientName.trim().length < 2) {
        res.status(400).json({ error: 'Ingresa el nombre del cliente.' });
        return;
      }
      if (typeof clientPhone !== 'string' || clientPhone.trim().length < 6) {
        res.status(400).json({ error: 'Ingresa el número de celular del cliente.' });
        return;
      }

      const cleanPhone = clientPhone.trim();
      const [byPhone] = await db
        .select({ id: clients.id })
        .from(clients)
        .where(eq(clients.phone, cleanPhone))
        .limit(1);

      if (byPhone) {
        resolvedClientId = byPhone.id;
      } else {
        const [createdClient] = await db
          .insert(clients)
          .values({
            fullName: clientName.trim(),
            phone: cleanPhone,
            email: typeof clientEmail === 'string' && clientEmail.trim() ? clientEmail.trim() : null,
          })
          .returning();
        resolvedClientId = createdClient!.id;
      }
    }

    const statusToUse =
      authUser.role !== 'cliente' && initialStatus === 'confirmada' ? 'confirmada' : 'pendiente';

    const created = await db.transaction(async (tx) => {
      const year = appointmentDate.slice(0, 4);
      const randomSuffix = crypto.randomInt(1000, 9999);
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(appointments);
      const code = `CIT-${year}-${String(count + 1).padStart(4, '0')}-${randomSuffix}`;

      const [appt] = await tx
        .insert(appointments)
        .values({
          code,
          clientId: resolvedClientId,
          barberId: Number(barberId),
          appointmentDate,
          startTime,
          endTime,
          totalPrice: totalPrice.toFixed(2),
          status: statusToUse,
          confirmedAt: statusToUse === 'confirmada' ? new Date() : null,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
        })
        .returning();

      await tx.insert(appointmentServices).values(
        chosenServices.map((s) => ({
          appointmentId: appt!.id,
          serviceId: s.id,
          serviceName: s.name,
          price: s.price,
          durationMinutes: s.durationMinutes,
          completed: false,
        })),
      );

      return appt!;
    });

    const [hydrated] = await hydrateAppointments([created]);
    res.status(201).json({ appointment: hydrated });
  } catch (error) {
    if (error instanceof BusinessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Create appointment failed:', error);
    res.status(500).json({ error: 'No se pudo registrar la cita.' });
  }
});

apiRouter.patch('/appointments/:id', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const id = Number(req.params['id']);
    const [existing] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }
    if (authUser.role === 'barbero' && existing.barberId !== authUser.barberId) {
      res.status(403).json({ error: 'Solo puedes editar tus propias citas.' });
      return;
    }

    const { barberId, appointmentDate, startTime, serviceIds, notes, status } = req.body ?? {};
    const targetBarberId = Number(barberId) || existing.barberId;
    const targetDate = DATE_RE.test(String(appointmentDate ?? '')) ? String(appointmentDate) : existing.appointmentDate;
    const targetStart = TIME_RE.test(String(startTime ?? '')) ? String(startTime) : existing.startTime;

    let chosenServices = await db
      .select()
      .from(appointmentServices)
      .where(eq(appointmentServices.appointmentId, id));

    let totalDuration = chosenServices.reduce((a, s) => a + s.durationMinutes, 0);
    let totalPrice = chosenServices.reduce((a, s) => a + Number(s.price), 0);
    let replaceServices: Array<typeof services.$inferSelect> | null = null;

    if (Array.isArray(serviceIds) && serviceIds.length > 0) {
      const cleanIds = serviceIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const fetched = await db.select().from(services).where(inArray(services.id, cleanIds));
      if (fetched.length !== cleanIds.length) {
        res.status(400).json({ error: 'Servicios inválidos.' });
        return;
      }
      replaceServices = fetched;
      totalDuration = fetched.reduce((a, s) => a + s.durationMinutes, 0);
      totalPrice = fetched.reduce((a, s) => a + Number(s.price), 0);
    }

    const targetEnd = minutesToTime(timeToMinutes(targetStart) + Math.max(15, totalDuration));
    await validateBarberSlot(targetBarberId, targetDate, targetStart, targetEnd, id);

    await db.transaction(async (tx) => {
      await tx
        .update(appointments)
        .set({
          barberId: targetBarberId,
          appointmentDate: targetDate,
          startTime: targetStart,
          endTime: targetEnd,
          totalPrice: totalPrice.toFixed(2),
          notes: typeof notes === 'string' ? notes.trim() || null : existing.notes,
          status: typeof status === 'string' ? status : existing.status,
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, id));

      if (replaceServices) {
        await tx.delete(appointmentServices).where(eq(appointmentServices.appointmentId, id));
        await tx.insert(appointmentServices).values(
          replaceServices.map((s) => ({
            appointmentId: id,
            serviceId: s.id,
            serviceName: s.name,
            price: s.price,
            durationMinutes: s.durationMinutes,
            completed: false,
          })),
        );
      }
    });

    const [updated] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    const [hydrated] = await hydrateAppointments([updated!]);
    res.json({ appointment: hydrated });
  } catch (error) {
    if (error instanceof BusinessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Update appointment failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar la cita.' });
  }
});

apiRouter.patch(
  '/appointments/:id/tracking',
  requireAuth,
  requireRole('admin', 'barbero'),
  async (req: AuthRequest, res) => {
    try {
      const authUser = req.authUser!;
      const id = Number(req.params['id']);
      const { step } = req.body ?? {};

      const [existing] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Cita no encontrada.' });
        return;
      }
      if (authUser.role === 'barbero' && existing.barberId !== authUser.barberId) {
        res.status(403).json({ error: 'Solo puedes actualizar citas asignadas a tu agenda.' });
        return;
      }

      const now = new Date();
      const updates: Partial<typeof appointments.$inferInsert> = { updatedAt: now };

      switch (step) {
        case 'confirm':
          updates.status = 'confirmada';
          updates.confirmedAt = existing.confirmedAt ?? now;
          break;
        case 'arrive':
          updates.status = existing.status === 'pendiente' ? 'confirmada' : existing.status;
          updates.confirmedAt = existing.confirmedAt ?? now;
          updates.arrivedAt = now;
          break;
        case 'start':
          updates.status = 'en_atencion';
          updates.confirmedAt = existing.confirmedAt ?? now;
          updates.arrivedAt = existing.arrivedAt ?? now;
          updates.startedAt = now;
          break;
        case 'verify_services':
          updates.status = existing.status === 'finalizada' ? 'finalizada' : 'en_atencion';
          updates.confirmedAt = existing.confirmedAt ?? now;
          updates.arrivedAt = existing.arrivedAt ?? now;
          updates.startedAt = existing.startedAt ?? now;
          updates.servicesVerifiedAt = now;
          await db
            .update(appointmentServices)
            .set({ completed: true })
            .where(eq(appointmentServices.appointmentId, id));
          break;
        case 'complete':
          updates.status = 'finalizada';
          updates.confirmedAt = existing.confirmedAt ?? now;
          updates.arrivedAt = existing.arrivedAt ?? now;
          updates.startedAt = existing.startedAt ?? now;
          updates.servicesVerifiedAt = existing.servicesVerifiedAt ?? now;
          updates.completedAt = now;
          await db
            .update(appointmentServices)
            .set({ completed: true })
            .where(eq(appointmentServices.appointmentId, id));
          break;
        case 'no_show':
          updates.status = 'no_asistio';
          break;
        default:
          res.status(400).json({ error: 'Paso de seguimiento inválido.' });
          return;
      }

      await db.update(appointments).set(updates).where(eq(appointments.id, id));
      const [updated] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
      const [hydrated] = await hydrateAppointments([updated!]);
      res.json({ appointment: hydrated });
    } catch (error) {
      console.error('Tracking update failed:', error);
      res.status(500).json({ error: 'No se pudo actualizar el seguimiento de la cita.' });
    }
  },
);

apiRouter.patch('/appointments/:id/reschedule', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const id = Number(req.params['id']);
    const { appointmentDate, startTime, barberId } = req.body ?? {};

    const [existing] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }

    if (authUser.role === 'cliente' && existing.clientId !== authUser.clientId) {
      res.status(403).json({ error: 'No puedes reprogramar citas de otros clientes.' });
      return;
    }
    if (authUser.role === 'barbero' && existing.barberId !== authUser.barberId) {
      res.status(403).json({ error: 'Solo puedes reprogramar tus propias citas.' });
      return;
    }
    if (['finalizada', 'cancelada'].includes(existing.status)) {
      res.status(400).json({ error: 'No es posible reprogramar una cita finalizada o cancelada.' });
      return;
    }
    if (!DATE_RE.test(String(appointmentDate ?? '')) || !TIME_RE.test(String(startTime ?? ''))) {
      res.status(400).json({ error: 'Fecha u hora de reprogramación inválida.' });
      return;
    }

    const duration = Math.max(15, timeToMinutes(existing.endTime) - timeToMinutes(existing.startTime));
    const newEnd = minutesToTime(timeToMinutes(startTime) + duration);
    const targetBarber = Number(barberId) || existing.barberId;

    await validateBarberSlot(targetBarber, appointmentDate, startTime, newEnd, id);

    await db
      .update(appointments)
      .set({
        barberId: targetBarber,
        appointmentDate,
        startTime,
        endTime: newEnd,
        status: authUser.role === 'cliente' ? 'pendiente' : existing.status,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, id));

    const [updated] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    const [hydrated] = await hydrateAppointments([updated!]);
    res.json({ appointment: hydrated });
  } catch (error) {
    if (error instanceof BusinessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Reschedule failed:', error);
    res.status(500).json({ error: 'No se pudo reprogramar la cita.' });
  }
});

apiRouter.patch('/appointments/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const id = Number(req.params['id']);
    const { reason } = req.body ?? {};

    const [existing] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }

    if (authUser.role === 'cliente' && existing.clientId !== authUser.clientId) {
      res.status(403).json({ error: 'No puedes cancelar citas de otros clientes.' });
      return;
    }
    if (authUser.role === 'barbero' && existing.barberId !== authUser.barberId) {
      res.status(403).json({ error: 'Solo puedes cancelar citas de tu agenda.' });
      return;
    }
    if (existing.status === 'finalizada') {
      res.status(400).json({ error: 'No se puede cancelar una cita ya finalizada.' });
      return;
    }

    await db
      .update(appointments)
      .set({
        status: 'cancelada',
        cancellationReason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Cancelada por el usuario',
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, id));

    const [updated] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    const [hydrated] = await hydrateAppointments([updated!]);
    res.json({ appointment: hydrated });
  } catch (error) {
    console.error('Cancel appointment failed:', error);
    res.status(500).json({ error: 'No se pudo cancelar la cita.' });
  }
});

// ─── Clients ────────────────────────────────────────────────────────────────

apiRouter.get('/clients', requireAuth, requireRole('admin', 'barbero'), async (req, res) => {
  try {
    const search = String(req.query['search'] ?? '').trim();
    const clientRows = await db
      .select()
      .from(clients)
      .where(
        search
          ? or(ilike(clients.fullName, `%${search}%`), ilike(clients.phone, `%${search}%`))
          : undefined,
      )
      .orderBy(desc(clients.createdAt));

    if (clientRows.length === 0) {
      res.json({ clients: [] });
      return;
    }

    const clientIds = clientRows.map((c) => c.id);
    const apptRows = await db
      .select()
      .from(appointments)
      .where(inArray(appointments.clientId, clientIds))
      .orderBy(desc(appointments.appointmentDate), desc(appointments.startTime));

    const apptIds = apptRows.map((a) => a.id);
    const [paymentRows, apptSvcRows, barberRows] = await Promise.all([
      apptIds.length > 0 ? db.select().from(payments).where(inArray(payments.appointmentId, apptIds)) : Promise.resolve([]),
      apptIds.length > 0
        ? db.select().from(appointmentServices).where(inArray(appointmentServices.appointmentId, apptIds))
        : Promise.resolve([]),
      db.select().from(barbers),
    ]);

    const barberMap = new Map(barberRows.map((b) => [b.id, b.fullName]));

    const enriched = clientRows.map((client) => {
      const visits = apptRows.filter((a) => a.clientId === client.id);
      const visitIds = new Set(visits.map((v) => v.id));
      const totalSpent = paymentRows
        .filter((p) => visitIds.has(p.appointmentId))
        .reduce((sum, p) => sum + Number(p.amount), 0);
      const completedVisits = visits.filter((v) => v.status === 'finalizada');
      const lastVisit = visits[0] ?? null;

      return {
        ...client,
        visitCount: completedVisits.length,
        totalAppointments: visits.length,
        totalSpent,
        lastBarberName: lastVisit ? barberMap.get(lastVisit.barberId) ?? 'N/A' : null,
        history: visits.slice(0, 10).map((v) => ({
          id: v.id,
          code: v.code,
          date: v.appointmentDate,
          startTime: v.startTime,
          status: v.status,
          barberName: barberMap.get(v.barberId) ?? 'Barbero',
          totalPrice: Number(v.totalPrice),
          services: apptSvcRows.filter((s) => s.appointmentId === v.id).map((s) => s.serviceName),
        })),
      };
    });

    res.json({ clients: enriched });
  } catch (error) {
    console.error('List clients failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los clientes.' });
  }
});

apiRouter.post('/clients', requireAuth, requireRole('admin', 'barbero'), async (req, res) => {
  try {
    const { fullName, phone, email, notes, preferences } = req.body ?? {};
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa nombres y apellidos del cliente.' });
      return;
    }
    if (typeof phone !== 'string' || phone.trim().length < 6) {
      res.status(400).json({ error: 'Ingresa un número de celular válido.' });
      return;
    }

    const [created] = await db
      .insert(clients)
      .values({
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: typeof email === 'string' && email.trim() ? email.trim() : null,
        notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
        preferences: typeof preferences === 'string' && preferences.trim() ? preferences.trim() : null,
      })
      .returning();

    res.status(201).json({ client: { ...created!, visitCount: 0, totalAppointments: 0, totalSpent: 0, history: [] } });
  } catch (error) {
    console.error('Create client failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el cliente.' });
  }
});

apiRouter.patch('/clients/:id', requireAuth, requireRole('admin', 'barbero'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const { fullName, phone, email, notes, preferences } = req.body ?? {};

    const [existing] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }

    const [updated] = await db
      .update(clients)
      .set({
        fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : existing.fullName,
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : existing.phone,
        email: typeof email === 'string' ? email.trim() || null : existing.email,
        notes: typeof notes === 'string' ? notes.trim() || null : existing.notes,
        preferences: typeof preferences === 'string' ? preferences.trim() || null : existing.preferences,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning();

    res.json({ client: updated });
  } catch (error) {
    console.error('Update client failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el cliente.' });
  }
});

// ─── Barbers & Schedules ────────────────────────────────────────────────────

apiRouter.get('/barbers', requireAuth, async (_req, res) => {
  try {
    await ensureBaseCatalog();
    const [barberRows, scheduleRows, apptStats] = await Promise.all([
      db
        .select({
          id: barbers.id,
          userId: barbers.userId,
          fullName: barbers.fullName,
          photoUrl: barbers.photoUrl,
          phone: barbers.phone,
          specialty: barbers.specialty,
          bio: barbers.bio,
          isActive: barbers.isActive,
          createdAt: barbers.createdAt,
          updatedAt: barbers.updatedAt,
        })
        .from(barbers)
        .orderBy(barbers.id),
      db.select().from(schedules).orderBy(schedules.dayOfWeek),
      db
        .select({
          barberId: appointments.barberId,
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${appointments.status} = 'finalizada')::int`,
        })
        .from(appointments)
        .groupBy(appointments.barberId),
    ]);

    const statMap = new Map(apptStats.map((s) => [s.barberId, s]));

    res.json({
      barbers: barberRows.map((b) => ({
        ...b,
        schedules: scheduleRows.filter((sc) => sc.barberId === b.id),
        stats: statMap.get(b.id) ?? { total: 0, completed: 0 },
      })),
    });
  } catch (error) {
    console.error('List barbers failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los barberos.' });
  }
});

apiRouter.get('/barbers/:id/photo', async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).end();
      return;
    }
    const [row] = await db
      .select({ photoData: barbers.photoData, photoMime: barbers.photoMime })
      .from(barbers)
      .where(eq(barbers.id, id))
      .limit(1);

    if (!row || !row.photoData || !row.photoMime) {
      res.status(404).end();
      return;
    }

    const buffer = Buffer.from(row.photoData, 'base64');
    res.setHeader('Content-Type', row.photoMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (error) {
    console.error('Serve barber photo failed:', error);
    res.status(500).end();
  }
});

apiRouter.post('/barbers', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { fullName, phone, specialty, bio, photoUrl, photoUpload, email, password } = req.body ?? {};
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa el nombre completo del barbero.' });
      return;
    }
    if (typeof phone !== 'string' || phone.trim().length < 6) {
      res.status(400).json({ error: 'Ingresa un número de celular válido.' });
      return;
    }
    if (typeof specialty !== 'string' || specialty.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa la especialidad del barbero.' });
      return;
    }

    const validatedUpload = parseAndValidateImageUpload(photoUpload);

    const result = await db.transaction(async (tx) => {
      let linkedUserId: number | null = null;

      if (typeof email === 'string' && email.trim()) {
        const normalizedEmail = email.trim().toLowerCase();
        const [existingEmail] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);

        if (existingEmail) {
          throw new BusinessError(409, 'Ya existe un usuario con ese correo electrónico.');
        }

        if (typeof password !== 'string' || password.length < 8) {
          throw new BusinessError(400, 'La contraseña de acceso debe tener al menos 8 caracteres.');
        }

        const [barberRole] = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(eq(roles.name, 'barbero'))
          .limit(1);

        const [createdUser] = await tx
          .insert(users)
          .values({
            uid: `local_${crypto.randomUUID()}`,
            roleId: barberRole!.id,
            fullName: fullName.trim(),
            email: normalizedEmail,
            phone: phone.trim(),
            passwordHash: hashPassword(password),
            isActive: true,
          })
          .returning();
        linkedUserId = createdUser!.id;
      }

      const safePresetUrl =
        typeof photoUrl === 'string' && photoUrl.startsWith('/src/assets/images/')
          ? photoUrl
          : '/src/assets/images/barber_carlos_portrait_1796936050602.jpg';

      const [barber] = await tx
        .insert(barbers)
        .values({
          userId: linkedUserId,
          fullName: fullName.trim(),
          phone: phone.trim(),
          specialty: specialty.trim(),
          bio: typeof bio === 'string' ? bio.trim() || null : null,
          photoUrl: safePresetUrl,
          photoData: validatedUpload?.base64 ?? null,
          photoMime: validatedUpload?.mimeType ?? null,
          isActive: true,
        })
        .returning({
          id: barbers.id,
          userId: barbers.userId,
          fullName: barbers.fullName,
          photoUrl: barbers.photoUrl,
          phone: barbers.phone,
          specialty: barbers.specialty,
          bio: barbers.bio,
          isActive: barbers.isActive,
          createdAt: barbers.createdAt,
          updatedAt: barbers.updatedAt,
        });

      let finalBarber = barber!;
      if (validatedUpload) {
        const dynamicUrl = `/api/barbers/${barber!.id}/photo?v=${Date.now()}`;
        const [updatedWithPhoto] = await tx
          .update(barbers)
          .set({ photoUrl: dynamicUrl })
          .where(eq(barbers.id, barber!.id))
          .returning({
            id: barbers.id,
            userId: barbers.userId,
            fullName: barbers.fullName,
            photoUrl: barbers.photoUrl,
            phone: barbers.phone,
            specialty: barbers.specialty,
            bio: barbers.bio,
            isActive: barbers.isActive,
            createdAt: barbers.createdAt,
            updatedAt: barbers.updatedAt,
          });
        finalBarber = updatedWithPhoto!;
      }

      const defaultSchedules = Array.from({ length: 7 }, (_, day) => ({
        barberId: finalBarber.id,
        dayOfWeek: day,
        startTime: day === 0 ? '10:00' : '09:00',
        endTime: day === 0 ? '15:00' : '20:00',
        isAvailable: day !== 0,
      }));
      await tx.insert(schedules).values(defaultSchedules);

      return finalBarber;
    });

    res.status(201).json({ barber: result });
  } catch (error) {
    if (error instanceof BusinessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Create barber failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el barbero.' });
  }
});

apiRouter.patch('/barbers/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const [existing] = await db.select().from(barbers).where(eq(barbers.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Barbero no encontrado.' });
      return;
    }

    const { fullName, phone, specialty, bio, photoUrl, photoUpload, isActive } = req.body ?? {};
    const validatedUpload = parseAndValidateImageUpload(photoUpload);

    let nextPhotoUrl = existing.photoUrl;
    let nextPhotoData = existing.photoData;
    let nextPhotoMime = existing.photoMime;

    if (validatedUpload) {
      nextPhotoData = validatedUpload.base64;
      nextPhotoMime = validatedUpload.mimeType;
      nextPhotoUrl = `/api/barbers/${id}/photo?v=${Date.now()}`;
    } else if (typeof photoUrl === 'string' && photoUrl.startsWith('/src/assets/images/')) {
      nextPhotoUrl = photoUrl;
      nextPhotoData = null;
      nextPhotoMime = null;
    }

    const [updated] = await db
      .update(barbers)
      .set({
        fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : existing.fullName,
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : existing.phone,
        specialty: typeof specialty === 'string' && specialty.trim() ? specialty.trim() : existing.specialty,
        bio: typeof bio === 'string' ? bio.trim() || null : existing.bio,
        photoUrl: nextPhotoUrl,
        photoData: nextPhotoData,
        photoMime: nextPhotoMime,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(barbers.id, id))
      .returning({
        id: barbers.id,
        userId: barbers.userId,
        fullName: barbers.fullName,
        photoUrl: barbers.photoUrl,
        phone: barbers.phone,
        specialty: barbers.specialty,
        bio: barbers.bio,
        isActive: barbers.isActive,
        createdAt: barbers.createdAt,
        updatedAt: barbers.updatedAt,
      });

    res.json({ barber: updated });
  } catch (error) {
    if (error instanceof BusinessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Update barber failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el barbero.' });
  }
});

apiRouter.put('/barbers/:id/schedules', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const barberId = Number(req.params['id']);

    if (authUser.role === 'barbero' && authUser.barberId !== barberId) {
      res.status(403).json({ error: 'Solo puedes modificar tu propio horario.' });
      return;
    }

    const items = req.body?.schedules;
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Envía la lista de horarios por día.' });
      return;
    }

    for (const item of items) {
      const dayOfWeek = Number(item.dayOfWeek);
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) continue;
      const startTime = TIME_RE.test(String(item.startTime ?? '')) ? String(item.startTime) : '09:00';
      const endTime = TIME_RE.test(String(item.endTime ?? '')) ? String(item.endTime) : '20:00';
      const isAvailable = Boolean(item.isAvailable);

      if (isAvailable && timeToMinutes(endTime) <= timeToMinutes(startTime)) {
        res.status(400).json({ error: 'La hora de salida debe ser posterior a la hora de entrada.' });
        return;
      }

      await db
        .insert(schedules)
        .values({ barberId, dayOfWeek, startTime, endTime, isAvailable, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [schedules.barberId, schedules.dayOfWeek],
          set: { startTime, endTime, isAvailable, updatedAt: new Date() },
        });
    }

    const updated = await db
      .select()
      .from(schedules)
      .where(eq(schedules.barberId, barberId))
      .orderBy(schedules.dayOfWeek);

    res.json({ schedules: updated });
  } catch (error) {
    console.error('Update schedules failed:', error);
    res.status(500).json({ error: 'No se pudo guardar el horario.' });
  }
});

// ─── Services ───────────────────────────────────────────────────────────────

apiRouter.get('/services', requireAuth, async (_req, res) => {
  try {
    await ensureBaseCatalog();
    const list = await db.select().from(services).orderBy(services.id);
    res.json({ services: list.map((s) => ({ ...s, price: Number(s.price) })) });
  } catch (error) {
    console.error('List services failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los servicios.' });
  }
});

apiRouter.post('/services', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { name, description, price, durationMinutes } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa el nombre del servicio.' });
      return;
    }
    const numPrice = Number(price);
    const numDuration = Number(durationMinutes);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      res.status(400).json({ error: 'Ingresa un precio válido mayor a 0.' });
      return;
    }
    if (!Number.isInteger(numDuration) || numDuration < 10 || numDuration > 300) {
      res.status(400).json({ error: 'La duración estimada debe estar entre 10 y 300 minutos.' });
      return;
    }

    const [created] = await db
      .insert(services)
      .values({
        name: name.trim(),
        description: typeof description === 'string' && description.trim() ? description.trim() : 'Servicio de barbería profesional.',
        price: numPrice.toFixed(2),
        durationMinutes: numDuration,
        isActive: true,
      })
      .returning();

    res.status(201).json({ service: { ...created!, price: Number(created!.price) } });
  } catch (error) {
    console.error('Create service failed:', error);
    res.status(500).json({ error: 'No se pudo crear el servicio.' });
  }
});

apiRouter.patch('/services/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const [existing] = await db.select().from(services).where(eq(services.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Servicio no encontrado.' });
      return;
    }

    const { name, description, price, durationMinutes, isActive } = req.body ?? {};
    const numPrice = price !== undefined ? Number(price) : Number(existing.price);
    const numDuration = durationMinutes !== undefined ? Number(durationMinutes) : existing.durationMinutes;

    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      res.status(400).json({ error: 'Precio inválido.' });
      return;
    }
    if (!Number.isInteger(numDuration) || numDuration < 10 || numDuration > 300) {
      res.status(400).json({ error: 'Duración inválida.' });
      return;
    }

    const [updated] = await db
      .update(services)
      .set({
        name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
        description: typeof description === 'string' && description.trim() ? description.trim() : existing.description,
        price: numPrice.toFixed(2),
        durationMinutes: numDuration,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(services.id, id))
      .returning();

    res.json({ service: { ...updated!, price: Number(updated!.price) } });
  } catch (error) {
    console.error('Update service failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el servicio.' });
  }
});

// ─── Payments & Financial Reports ───────────────────────────────────────────

apiRouter.get('/payments', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const methodFilter = String(req.query['method'] ?? '');

    const rows = await db
      .select({
        id: payments.id,
        appointmentId: payments.appointmentId,
        amount: payments.amount,
        method: payments.method,
        reference: payments.reference,
        notes: payments.notes,
        paidAt: payments.paidAt,
        appointmentCode: appointments.code,
        appointmentDate: appointments.appointmentDate,
        barberId: appointments.barberId,
        barberName: barbers.fullName,
        clientName: clients.fullName,
        clientPhone: clients.phone,
      })
      .from(payments)
      .innerJoin(appointments, eq(payments.appointmentId, appointments.id))
      .innerJoin(barbers, eq(appointments.barberId, barbers.id))
      .innerJoin(clients, eq(appointments.clientId, clients.id))
      .where(
        and(
          authUser.role === 'barbero' && authUser.barberId
            ? eq(appointments.barberId, authUser.barberId)
            : undefined,
          methodFilter && methodFilter !== 'todos' ? eq(payments.method, methodFilter) : undefined,
        ),
      )
      .orderBy(desc(payments.paidAt));

    res.json({
      payments: rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    });
  } catch (error) {
    console.error('List payments failed:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial de pagos.' });
  }
});

apiRouter.post('/payments', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const { appointmentId, amount, method, reference, notes, markCompleted } = req.body ?? {};

    const apptId = Number(appointmentId);
    const numAmount = Number(amount);

    if (!Number.isInteger(apptId) || apptId <= 0) {
      res.status(400).json({ error: 'Cita inválida.' });
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      res.status(400).json({ error: 'El monto del pago debe ser mayor a 0.' });
      return;
    }
    if (!VALID_PAYMENT_METHODS.includes(method)) {
      res.status(400).json({ error: 'Método de pago inválido. Usa efectivo, yape, plin o transferencia.' });
      return;
    }

    const [appt] = await db.select().from(appointments).where(eq(appointments.id, apptId)).limit(1);
    if (!appt) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }
    if (authUser.role === 'barbero' && appt.barberId !== authUser.barberId) {
      res.status(403).json({ error: 'Solo puedes registrar pagos de tus propias citas.' });
      return;
    }
    if (appt.status === 'cancelada') {
      res.status(400).json({ error: 'No se puede registrar un pago para una cita cancelada.' });
      return;
    }

    const payment = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(payments)
        .values({
          appointmentId: apptId,
          amount: numAmount.toFixed(2),
          method,
          reference: typeof reference === 'string' && reference.trim() ? reference.trim() : null,
          notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
          recordedByUserId: authUser.id,
        })
        .returning();

      if (markCompleted !== false && appt.status !== 'finalizada') {
        const now = new Date();
        await tx
          .update(appointments)
          .set({
            status: 'finalizada',
            confirmedAt: appt.confirmedAt ?? now,
            arrivedAt: appt.arrivedAt ?? now,
            startedAt: appt.startedAt ?? now,
            servicesVerifiedAt: appt.servicesVerifiedAt ?? now,
            completedAt: now,
            updatedAt: now,
          })
          .where(eq(appointments.id, apptId));

        await tx
          .update(appointmentServices)
          .set({ completed: true })
          .where(eq(appointmentServices.appointmentId, apptId));
      }

      return inserted!;
    });

    res.status(201).json({ payment: { ...payment, amount: Number(payment.amount) } });
  } catch (error) {
    console.error('Create payment failed:', error);
    res.status(500).json({ error: 'No se pudo registrar el pago.' });
  }
});

apiRouter.get('/reports', requireAuth, requireRole('admin', 'barbero'), async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const today = DATE_RE.test(String(req.query['date'] ?? ''))
      ? String(req.query['date'])
      : getTodayDateString();
    const weekStart = shiftDateString(today, -6);
    const monthStart = `${today.slice(0, 7)}-01`;

    const isBarber = authUser.role === 'barbero';
    const barberFilter = isBarber && authUser.barberId ? eq(appointments.barberId, authUser.barberId) : undefined;

    const allPayments = await db
      .select({
        amount: payments.amount,
        method: payments.method,
        appointmentDate: appointments.appointmentDate,
        barberId: appointments.barberId,
        barberName: barbers.fullName,
      })
      .from(payments)
      .innerJoin(appointments, eq(payments.appointmentId, appointments.id))
      .innerJoin(barbers, eq(appointments.barberId, barbers.id))
      .where(barberFilter);

    const dailyRevenue = allPayments
      .filter((p) => p.appointmentDate === today)
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const weeklyRevenue = allPayments
      .filter((p) => p.appointmentDate >= weekStart && p.appointmentDate <= today)
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const monthlyRevenue = allPayments
      .filter((p) => p.appointmentDate >= monthStart && p.appointmentDate <= today)
      .reduce((acc, p) => acc + Number(p.amount), 0);

    const byMethod = VALID_PAYMENT_METHODS.map((method) => ({
      method,
      total: allPayments.filter((p) => p.method === method).reduce((acc, p) => acc + Number(p.amount), 0),
      count: allPayments.filter((p) => p.method === method).length,
    }));

    const serviceStats = await db
      .select({
        serviceName: appointmentServices.serviceName,
        count: sql<number>`count(*)::int`,
        revenue: sql<string>`coalesce(sum(${appointmentServices.price}), 0)`,
      })
      .from(appointmentServices)
      .innerJoin(appointments, eq(appointmentServices.appointmentId, appointments.id))
      .where(barberFilter ? and(ne(appointments.status, 'cancelada'), barberFilter) : ne(appointments.status, 'cancelada'))
      .groupBy(appointmentServices.serviceName)
      .orderBy(desc(sql`sum(${appointmentServices.price})`));

    const barberPerformance = await db
      .select({
        barberId: barbers.id,
        barberName: barbers.fullName,
        specialty: barbers.specialty,
        totalAppointments: sql<number>`count(distinct ${appointments.id})::int`,
        completedAppointments: sql<number>`count(distinct ${appointments.id}) filter (where ${appointments.status} = 'finalizada')::int`,
        revenue: sql<string>`coalesce(sum(${payments.amount}), 0)`,
      })
      .from(barbers)
      .leftJoin(appointments, eq(barbers.id, appointments.barberId))
      .leftJoin(payments, eq(appointments.id, payments.appointmentId))
      .where(isBarber && authUser.barberId ? eq(barbers.id, authUser.barberId) : undefined)
      .groupBy(barbers.id)
      .orderBy(desc(sql`coalesce(sum(${payments.amount}), 0)`));

    res.json({
      totals: { dailyRevenue, weeklyRevenue, monthlyRevenue },
      byMethod,
      topServices: serviceStats.map((s) => ({
        serviceName: s.serviceName,
        count: s.count,
        revenue: Number(s.revenue),
      })),
      barberPerformance: barberPerformance.map((b) => ({
        ...b,
        revenue: Number(b.revenue),
      })),
    });
  } catch (error) {
    console.error('Reports query failed:', error);
    res.status(500).json({ error: 'No se pudieron generar los reportes.' });
  }
});

// ─── WhatsApp Notifications ─────────────────────────────────────────────────

apiRouter.get('/notifications', requireAuth, requireRole('admin', 'barbero'), async (_req, res) => {
  try {
    const list = await db
      .select({
        id: notifications.id,
        appointmentId: notifications.appointmentId,
        clientId: notifications.clientId,
        channel: notifications.channel,
        recipientPhone: notifications.recipientPhone,
        message: notifications.message,
        status: notifications.status,
        sentAt: notifications.sentAt,
        createdAt: notifications.createdAt,
        appointmentCode: appointments.code,
        appointmentDate: appointments.appointmentDate,
        startTime: appointments.startTime,
        clientName: clients.fullName,
      })
      .from(notifications)
      .innerJoin(appointments, eq(notifications.appointmentId, appointments.id))
      .innerJoin(clients, eq(notifications.clientId, clients.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({ notifications: list });
  } catch (error) {
    console.error('List notifications failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar las notificaciones.' });
  }
});

apiRouter.post('/notifications/generate', requireAuth, requireRole('admin', 'barbero'), async (req, res) => {
  try {
    const appointmentId = Number(req.body?.appointmentId);
    if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
      res.status(400).json({ error: 'Cita inválida.' });
      return;
    }

    const [appt] = await db.select().from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
    if (!appt) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }

    const [hydrated] = await hydrateAppointments([appt]);
    if (!hydrated || !hydrated.client || !hydrated.barber) {
      res.status(400).json({ error: 'Datos de cliente o barbero incompletos.' });
      return;
    }

    const serviceNames = hydrated.services.map((s) => s.serviceName).join(', ');
    const customText = typeof req.body?.customMessage === 'string' && req.body.customMessage.trim()
      ? req.body.customMessage.trim()
      : `Hola ${hydrated.client.fullName}, te saludamos de Aurelia Barbería. Te recordamos tu cita (${hydrated.code}) para el día ${hydrated.appointmentDate} a las ${hydrated.startTime} hrs con ${hydrated.barber.fullName}. Servicio(s): ${serviceNames}. Total estimado: S/ ${hydrated.totalPrice.toFixed(2)}. Por favor confírmanos tu asistencia. ¡Te esperamos!`;

    const [saved] = await db
      .insert(notifications)
      .values({
        appointmentId: hydrated.id,
        clientId: hydrated.client.id,
        channel: 'whatsapp',
        recipientPhone: hydrated.client.phone,
        message: customText,
        status: 'generado',
      })
      .returning();

    const phoneDigits = hydrated.client.phone.replace(/[^\d]/g, '');
    const whatsappUrl = phoneDigits.length >= 6
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(customText)}`
      : null;

    res.status(201).json({ notification: saved, whatsappUrl });
  } catch (error) {
    console.error('Generate WhatsApp notification failed:', error);
    res.status(500).json({ error: 'No se pudo generar el recordatorio de WhatsApp.' });
  }
});

apiRouter.patch('/notifications/:id/mark-sent', requireAuth, requireRole('admin', 'barbero'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const [updated] = await db
      .update(notifications)
      .set({ status: 'enviado', sentAt: new Date() })
      .where(eq(notifications.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Notificación no encontrada.' });
      return;
    }
    res.json({ notification: updated });
  } catch (error) {
    console.error('Mark notification sent failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el estado del recordatorio.' });
  }
});

// ─── Users & Roles Administration ───────────────────────────────────────────

apiRouter.get('/users', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [userList, roleList, barberList] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
          createdAt: users.createdAt,
          roleName: roles.name,
        })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(users.createdAt)),
      db.select().from(roles).orderBy(roles.id),
      db.select({ id: barbers.id, userId: barbers.userId, fullName: barbers.fullName }).from(barbers),
    ]);

    res.json({
      users: userList.map((u) => ({
        ...u,
        barberId: barberList.find((b) => b.userId === u.id)?.id ?? null,
      })),
      roles: roleList,
    });
  } catch (error) {
    console.error('List users failed:', error);
    res.status(500).json({ error: 'No se pudieron cargar los usuarios.' });
  }
});

apiRouter.post('/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { fullName, email, phone, password, roleName, linkBarberId } = req.body ?? {};
    const validRoles: AppRole[] = ['admin', 'barbero', 'cliente'];
    if (!validRoles.includes(roleName)) {
      res.status(400).json({ error: 'Rol inválido.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Nombre completo requerido.' });
      return;
    }
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Correo inválido.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing) {
      res.status(409).json({ error: 'Ese correo ya está registrado.' });
      return;
    }

    const [roleRow] = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);

    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          roleId: roleRow!.id,
          fullName: fullName.trim(),
          email: normalizedEmail,
          phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
          passwordHash: hashPassword(password),
          isActive: true,
        })
        .returning();

      if (roleName === 'barbero') {
        if (Number.isInteger(Number(linkBarberId)) && Number(linkBarberId) > 0) {
          await tx
            .update(barbers)
            .set({ userId: u!.id, updatedAt: new Date() })
            .where(eq(barbers.id, Number(linkBarberId)));
        } else {
          const [b] = await tx
            .insert(barbers)
            .values({
              userId: u!.id,
              fullName: fullName.trim(),
              phone: typeof phone === 'string' && phone.trim() ? phone.trim() : '+51 900 000 000',
              specialty: 'Estilismo & Barbería General',
              photoUrl: '/src/assets/images/barber_mateo_portrait_1796936052266.jpg',
              isActive: true,
            })
            .returning();
          await tx.insert(schedules).values(
            Array.from({ length: 7 }, (_, day) => ({
              barberId: b!.id,
              dayOfWeek: day,
              startTime: day === 0 ? '10:00' : '09:00',
              endTime: day === 0 ? '15:00' : '20:00',
              isAvailable: day !== 0,
            })),
          );
        }
      } else if (roleName === 'cliente') {
        await tx.insert(clients).values({
          userId: u!.id,
          fullName: fullName.trim(),
          phone: typeof phone === 'string' && phone.trim() ? phone.trim() : 'Pendiente',
          email: normalizedEmail,
        });
      }

      return u!;
    });

    res.status(201).json({
      user: {
        id: created.id,
        uid: created.uid,
        fullName: created.fullName,
        email: created.email,
        phone: created.phone,
        isActive: created.isActive,
        roleName,
      },
    });
  } catch (error) {
    console.error('Admin create user failed:', error);
    res.status(500).json({ error: 'No se pudo crear el usuario.' });
  }
});

apiRouter.patch('/users/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const { roleName, isActive } = req.body ?? {};
    const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    if (id === req.authUser!.id && isActive === false) {
      res.status(400).json({ error: 'No puedes desactivar tu propia cuenta.' });
      return;
    }

    let nextRoleId = existing.roleId;
    if (typeof roleName === 'string') {
      const [r] = await db.select().from(roles).where(eq(roles.name, roleName)).limit(1);
      if (!r) {
        res.status(400).json({ error: 'Rol inválido.' });
        return;
      }
      nextRoleId = r.id;
    }

    const [updated] = await db
      .update(users)
      .set({
        roleId: nextRoleId,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    res.json({ user: updated });
  } catch (error) {
    console.error('Update user failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el usuario.' });
  }
});
