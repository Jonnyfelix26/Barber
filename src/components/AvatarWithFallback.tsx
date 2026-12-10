import { useState } from 'react';
import { Scissors } from 'lucide-react';

interface Props {
  src: string | null | undefined;
  name: string;
  sizeClass?: string;
}

export function AvatarWithFallback({ src, name, sizeClass = 'w-12 h-12' }: Props) {
  const [failed, setFailed] = useState(false);

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-[#111111] border border-[#C9A24D]/40 text-[#E5C878] flex flex-col items-center justify-center shrink-0 select-none`}
        aria-label={name}
      >
        {initials ? (
          <span className="text-sm font-semibold tracking-wider">{initials}</span>
        ) : (
          <Scissors className="w-4 h-4" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Retrato de ${name}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover border border-neutral-200 shrink-0 bg-neutral-900`}
    />
  );
}
