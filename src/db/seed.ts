import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { barbers, roles, schedules, services } from './schema.ts';

let seedPromise: Promise<void> | null = null;

async function runSeed(): Promise<void> {
  try {
    // 1. Ensure the 3 core roles exist
    await db
      .insert(roles)
      .values([
        { name: 'admin', description: 'Acceso completo al sistema, reportes, horarios y usuarios' },
        { name: 'barbero', description: 'Gestión de su agenda, atención de citas y clientes asignados' },
        { name: 'cliente', description: 'Reserva de citas, consulta de servicios e historial personal' },
      ])
      .onConflictDoNothing({ target: roles.name });

    // 2. Seed initial services if table is empty
    const [{ count: serviceCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(services);

    if (serviceCount === 0) {
      await db.insert(services).values([
        {
          name: 'Corte Clásico',
          description: 'Corte tradicional a tijera y máquina, acabado limpio en contornos y lavado revitalizante.',
          price: '35.00',
          durationMinutes: 40,
          isActive: true,
        },
        {
          name: 'Corte Degradado (Fade)',
          description: 'Degradado de precisión high, mid o low fade con transición milimétrica a navaja.',
          price: '45.00',
          durationMinutes: 45,
          isActive: true,
        },
        {
          name: 'Corte y Barba',
          description: 'Servicio integral de corte personalizado más diseño, perfilado y ritual de barba.',
          price: '65.00',
          durationMinutes: 75,
          isActive: true,
        },
        {
          name: 'Perfilado de Barba',
          description: 'Alineado a navaja, rebaje simétrico, toalla caliente aromática y bálsamo hidratante.',
          price: '30.00',
          durationMinutes: 30,
          isActive: true,
        },
        {
          name: 'Diseño de Cejas',
          description: 'Perfilado sutil y simétrico a navaja y pinza respetando la expresión natural.',
          price: '15.00',
          durationMinutes: 15,
          isActive: true,
        },
        {
          name: 'Ritual Clásico & Toalla Caliente',
          description: 'Afeitado tradicional con doble espuma, aceites esenciales, toalla caliente y tónico frío.',
          price: '40.00',
          durationMinutes: 40,
          isActive: true,
        },
      ]);
    }

    // 3. Seed initial master barbers + weekly schedules if empty
    const [{ count: barberCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(barbers);

    if (barberCount === 0) {
      const insertedBarbers = await db
        .insert(barbers)
        .values([
          {
            fullName: 'Carlos Mendoza',
            photoUrl: '/src/assets/images/barber_carlos_portrait_1796936050602.jpg',
            phone: '+51 987 412 301',
            specialty: 'Corte Clásico & Ritual de Barba',
            bio: 'Maestro barbero con 15 años de trayectoria en tijera clásica y afeitado tradicional a navaja.',
            isActive: true,
          },
          {
            fullName: 'Mateo Vargas',
            photoUrl: '/src/assets/images/barber_mateo_portrait_1796936052266.jpg',
            phone: '+51 987 412 302',
            specialty: 'Degradados (Fade) & Diseño Urbano',
            bio: 'Especialista en skin fade, texturizado contemporáneo y perfilado geométrico.',
            isActive: true,
          },
          {
            fullName: 'Luciano Ríos',
            photoUrl: '/src/assets/images/barber_luciano_portrait_1796936050088.jpg',
            phone: '+51 987 412 303',
            specialty: 'Asesoría de Imagen & Barba Ejecutiva',
            bio: 'Experto en visagismo masculino, cortes ejecutivos y cuidado integral de barba larga.',
            isActive: true,
          },
        ])
        .returning();

      const scheduleRows: Array<{
        barberId: number;
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        isAvailable: boolean;
      }> = [];

      for (const barber of insertedBarbers) {
        for (let day = 0; day <= 6; day++) {
          scheduleRows.push({
            barberId: barber.id,
            dayOfWeek: day,
            startTime: day === 0 ? '10:00' : '09:00',
            endTime: day === 0 ? '15:00' : '20:00',
            isAvailable: day !== 0, // Lunes a Sábado activo por defecto, Domingo descanso configurable
          });
        }
      }

      if (scheduleRows.length > 0) {
        await db.insert(schedules).values(scheduleRows).onConflictDoNothing();
      }
    }
  } catch (error) {
    seedPromise = null;
    console.error('Failed to seed base catalog:', error);
    throw new Error('Error al inicializar el catálogo base de la barbería.', { cause: error });
  }
}

export function ensureBaseCatalog(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed();
  }
  return seedPromise;
}
