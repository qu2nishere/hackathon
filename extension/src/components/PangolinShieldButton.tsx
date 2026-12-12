import { useEffect, useRef, useState } from 'react';
import curledImg from '@/assets/pangolin-curled.webp';
import openImg from '@/assets/pangolin-open.webp';
import peekImg from '@/assets/pangolin-peek.webp';

interface PangolinShieldButtonProps {
  active: boolean;
  locked?: boolean;
  onToggle: () => void;
}

/**
 * Nút tròn linh vật tê tê tràn viền ở trung tâm Popup:
 * - Tắt bảo vệ: chú tê tê cười thân thiện.
 * - Bật bảo vệ: chạy animation cuộn tròn thành quả bóng giáp vảy xanh, định kỳ ló mặt ra quan sát.
 * - Khi chưa đồng ý điều khoản (`locked`): không thể bật, bấm vào sẽ nhắc đồng ý ở thanh dưới.
 */
export function PangolinShieldButton({ active, locked = false, onToggle }: PangolinShieldButtonProps) {
  const [peeking, setPeeking] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const prevActive = useRef(active);

  useEffect(() => {
    if (prevActive.current !== active) {
      prevActive.current = active;
      setAnimKey((k) => k + 1);
      setPeeking(false);
    }
  }, [active]);

  useEffect(() => {
    if (!active) {
      setPeeking(false);
      return;
    }
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const triggerPeek = () => {
      setPeeking(true);
      hideTimer = setTimeout(() => setPeeking(false), 1850);
    };
    const firstTimer = setTimeout(triggerPeek, 2200);
    const loop = setInterval(triggerPeek, 5400);
    return () => {
      clearTimeout(firstTimer);
      clearInterval(loop);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [active]);

  const label = locked
    ? 'Cần đồng ý điều khoản bảo mật bên dưới để bật bảo vệ'
    : active
      ? 'Đang bật bảo vệ — bấm để tắt'
      : 'Đang tắt bảo vệ — bấm để bật';

  return (
    <div className="relative flex items-center justify-center">
      {active && !locked && (
        <span
          aria-hidden="true"
          className="animate-shield-breathe pointer-events-none absolute h-[172px] w-[172px] rounded-full bg-forest-bright/25"
        />
      )}

      <button
        type="button"
        role="switch"
        aria-checked={active}
        aria-disabled={locked}
        aria-label={label}
        onClick={onToggle}
        className={`group relative flex h-[156px] w-[156px] items-center justify-center overflow-hidden rounded-full border-4 transition-all duration-200 ${
          locked
            ? 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-75 shadow-soft ring-1 ring-slate-200'
            : active
              ? 'cursor-pointer border-forest-leaf bg-[#14532D] shadow-soft-green ring-4 ring-white active:scale-95'
              : 'cursor-pointer border-white bg-forest-mint shadow-soft-md ring-1 ring-forest-line hover:ring-forest-leaf/40 active:scale-95'
        }`}
      >
        <div
          key={`${active ? 'on' : 'off'}-${animKey}`}
          className={`relative h-full w-full ${active ? 'animate-pangolin-curl' : 'animate-pangolin-uncurl'}`}
        >
          {active && !locked ? (
            <>
              <img
                src={curledImg}
                alt="Tê tê đang cuộn giáp bảo vệ"
                draggable={false}
                className={`absolute inset-0 h-full w-full scale-[1.03] object-cover transition-all duration-300 ${
                  peeking ? 'scale-100 opacity-0' : 'opacity-100'
                }`}
              />
              <img
                src={peekImg}
                alt="Tê tê ló mặt quan sát"
                draggable={false}
                className={`absolute inset-0 h-full w-full object-cover transition-all duration-300 ${
                  peeking ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
                }`}
              />
            </>
          ) : (
            <img
              src={openImg}
              alt="Chú tê tê ScamShield đang cười"
              draggable={false}
              className={`h-full w-full object-cover transition-transform duration-200 ${
                locked ? 'grayscale-[35%]' : 'group-hover:scale-[1.03]'
              }`}
            />
          )}
        </div>
      </button>
    </div>
  );
}
