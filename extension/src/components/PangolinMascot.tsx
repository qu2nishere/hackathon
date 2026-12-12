import mascotUrl from '@/assets/pangolin-mascot.png';
import { AlertTriangleIcon, CheckIcon, MoonIcon } from '@/components/Icons';

export type MascotMood = 'happy' | 'alert' | 'sleep';

interface PangolinMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
}

const MOOD_STYLE: Record<MascotMood, string> = {
  happy: 'bg-forest-leaf text-white',
  alert: 'bg-amber-400 text-forest-ink',
  sleep: 'bg-slate-200 text-slate-700',
};

/** Linh vật tê tê thân thiện của ScamShield cho trang cài đặt và quyền riêng tư. */
export function PangolinMascot({ mood = 'happy', size = 84, className = '' }: PangolinMascotProps) {
  return (
    <div
      className={`relative inline-block select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={mascotUrl}
        alt="Linh vật tê tê ScamShield"
        width={size}
        height={size}
        className={`h-full w-full rounded-full object-cover shadow-soft-md ring-2 ring-white/90 transition-all ${
          mood === 'sleep' ? 'opacity-85 grayscale-[35%]' : ''
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute -bottom-0.5 -right-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full shadow-soft ring-2 ring-white ${MOOD_STYLE[mood]}`}
      >
        {mood === 'happy' ? (
          <CheckIcon size={14} strokeWidth={2.5} />
        ) : mood === 'alert' ? (
          <AlertTriangleIcon size={14} strokeWidth={2.2} />
        ) : (
          <MoonIcon size={13} strokeWidth={2.2} />
        )}
      </span>
    </div>
  );
}
