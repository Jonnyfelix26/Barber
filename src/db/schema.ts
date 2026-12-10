import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // 'admin' | 'barbero' | 'cliente'
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase UID or 'local_<uuid>'
    roleId: integer('role_id')
      .references(() => roles.id)
      .notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone'),
    passwordHash: text('password_hash'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_role_id').on(table.roleId)],
);

export const clients = pgTable(
  'clients',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    notes: text('notes'),
    preferences: text('preferences'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_clients_phone').on(table.phone),
    index('idx_clients_full_name').on(table.fullName),
  ],
);

export const barbers = pgTable(
  'barbers',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    fullName: text('full_name').notNull(),
    photoUrl: text('photo_url'),
    photoData: text('photo_data'),
    photoMime: text('photo_mime'),
    phone: text('phone').notNull(),
    specialty: text('specialty').notNull(),
    bio: text('bio'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_barbers_active').on(table.isActive)],
);

export const schedules = pgTable(
  'schedules',
  {
    id: serial('id').primaryKey(),
    barberId: integer('barber_id')
      .references(() => barbers.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Domingo ... 6 = Sábado
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    isAvailable: boolean('is_available').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_schedules_barber_day').on(table.barberId, table.dayOfWeek),
  ],
);

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appointments = pgTable(
  'appointments',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    clientId: integer('client_id')
      .references(() => clients.id)
      .notNull(),
    barberId: integer('barber_id')
      .references(() => barbers.id)
      .notNull(),
    appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    totalPrice: numeric('total_price', { precision: 10, scale: 2 }).notNull(),
    status: text('status').default('pendiente').notNull(), // pendiente | confirmada | en_atencion | finalizada | cancelada | no_asistio
    confirmedAt: timestamp('confirmed_at'),
    arrivedAt: timestamp('arrived_at'),
    startedAt: timestamp('started_at'),
    servicesVerifiedAt: timestamp('services_verified_at'),
    completedAt: timestamp('completed_at'),
    notes: text('notes'),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_appointments_barber_date').on(table.barberId, table.appointmentDate),
    index('idx_appointments_client').on(table.clientId),
    index('idx_appointments_date_status').on(table.appointmentDate, table.status),
  ],
);

export const appointmentServices = pgTable(
  'appointment_services',
  {
    id: serial('id').primaryKey(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id, { onDelete: 'cascade' })
      .notNull(),
    serviceId: integer('service_id')
      .references(() => services.id)
      .notNull(),
    serviceName: text('service_name').notNull(),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    completed: boolean('completed').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_appt_services_appt').on(table.appointmentId)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id, { onDelete: 'cascade' })
      .notNull(),
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    method: text('method').notNull(), // efectivo | yape | plin | transferencia
    reference: text('reference'),
    notes: text('notes'),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_appointment').on(table.appointmentId),
    index('idx_payments_paid_at').on(table.paidAt),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    appointmentId: integer('appointment_id')
      .references(() => appointments.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: integer('client_id')
      .references(() => clients.id)
      .notNull(),
    channel: text('channel').default('whatsapp').notNull(),
    recipientPhone: text('recipient_phone').notNull(),
    message: text('message').notNull(),
    status: text('status').default('generado').notNull(), // generado | enviado
    sentAt: timestamp('sent_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_appt').on(table.appointmentId)],
);

export const rolesRelations = relations(roles, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one }) => ({
  role: one(roles, {
    fields: [users.roleId],
    references: [roles.id],
  }),
}));

export const clientsRelations = relations(clients, ({ one, many }) => ({
  user: one(users, {
    fields: [clients.userId],
    references: [users.id],
  }),
  appointments: many(appointments),
  notifications: many(notifications),
}));

export const barbersRelations = relations(barbers, ({ one, many }) => ({
  user: one(users, {
    fields: [barbers.userId],
    references: [users.id],
  }),
  schedules: many(schedules),
  appointments: many(appointments),
}));

export const schedulesRelations = relations(schedules, ({ one }) => ({
  barber: one(barbers, {
    fields: [schedules.barberId],
    references: [barbers.id],
  }),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  client: one(clients, {
    fields: [appointments.clientId],
    references: [clients.id],
  }),
  barber: one(barbers, {
    fields: [appointments.barberId],
    references: [barbers.id],
  }),
  services: many(appointmentServices),
  payments: many(payments),
  notifications: many(notifications),
}));

export const appointmentServicesRelations = relations(appointmentServices, ({ one }) => ({
  appointment: one(appointments, {
    fields: [appointmentServices.appointmentId],
    references: [appointments.id],
  }),
  service: one(services, {
    fields: [appointmentServices.serviceId],
    references: [services.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  appointment: one(appointments, {
    fields: [payments.appointmentId],
    references: [appointments.id],
  }),
  recordedBy: one(users, {
    fields: [payments.recordedByUserId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  appointment: one(appointments, {
    fields: [notifications.appointmentId],
    references: [appointments.id],
  }),
  client: one(clients, {
    fields: [notifications.clientId],
    references: [clients.id],
  }),
}));
