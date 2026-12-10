import {
  CheckCircle2,
  Clock,
  Scissors,
  UserX,
  XCircle,
  BadgeCheck,
} from 'lucide-react';
import { STATUS_LABELS, type AppointmentStatus } from '../types/barberia.ts';

interface Props {
  status: AppointmentStatus;
}

export function StatusIndicator({ status }: Props) {
  switch (status) {
    case 'pendiente':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
    case 'confirmada':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-900 bg-[#FBF7EC] border border-[#D4AF37]/50 px-2.5 py-1 rounded-md whitespace-nowrap">
          <BadgeCheck className="w-3.5 h-3.5 text-[#9A7209] shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
    case 'en_atencion':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-neutral-900 border border-neutral-900 px-2.5 py-1 rounded-md whitespace-nowrap">
          <Scissors className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
    case 'finalizada':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
    case 'cancelada':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-800 bg-red-50 border border-red-200 px-2.5 py-1 rounded-md whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
    case 'no_asistio':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 bg-neutral-100 border border-neutral-300 px-2.5 py-1 rounded-md whitespace-nowrap">
          <UserX className="w-3.5 h-3.5 shrink-0" />
          {STATUS_LABELS[status]}
        </span>
      );
  }
}
