import mascotUrl from '@/assets/pangolin-mascot.png';

export type MascotMood = 'happy' | 'alert' | 'sleep';

interface PangolinMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
}

const MOOD_BADGE: Record<MascotMood, { text: string; cls: string }> = {
  happy: { text: '✓', cls: 'bg-forest-leaf text-white' },
  alert: { text: '!', cls: 'bg-amber-400 text-forest-ink' },
  sleep: { text: 'Zzz', cls: 'bg-slate-200 text-slate-700' },
};

/** Linh vật tê tê thân thiện của ScamShield cho trang cài đặt. */
export function PangolinMascot({ mood = 'happy', size = 84, className = '' }: PangolinMascotProps) {
  const badge = MOOD_BADGE[mood];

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
          mood === 'sleep' ? 'opacity-80 grayscale-[45%]' : ''
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute -bottom-0.5 -right-0.5 inline-flex min-w-[24px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none shadow-soft ring-2 ring-white ${badge.cls}`}
      >
        {badge.text}
      </span>
    </div>
  );
}
