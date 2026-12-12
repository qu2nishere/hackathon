import { useId } from 'react';
import type { Platform } from '@/lib/types';

export interface PlatformMeta {
  key: Platform;
  label: string;
  desc: string;
}

export const PLATFORM_LIST: PlatformMeta[] = [
  { key: 'zalo', label: 'Zalo', desc: 'chat.zalo.me' },
  { key: 'messenger', label: 'Messenger', desc: 'messenger.com & Facebook' },
  { key: 'instagram', label: 'Instagram', desc: 'instagram.com/direct' },
  { key: 'discord', label: 'Discord', desc: 'discord.com' },
];

const officialIcons = import.meta.glob<string>('../assets/platforms/instagram.{svg,png}', {
  eager: true,
  import: 'default',
});
const INSTAGRAM_ICON: string | undefined = Object.values(officialIcons)[0];

/** Biểu tượng của 4 nền tảng trò chuyện được hỗ trợ. */
export function PlatformIcon({ platform, size = 24 }: { platform: Platform; size?: number }) {
  const uid = useId();
  switch (platform) {
    case 'zalo': {
      const clipId = `zalo-squircle-${uid}`;
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <defs>
            <clipPath id={clipId}>
              <rect x="2" y="2" width="44" height="44" rx="14" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <rect x="2" y="2" width="44" height="44" fill="#0068FF" />
            {/* Bong bóng trắng đặc trưng của Zalo chừa viền xanh bên trái và đáy */}
            <path
              d="M27.5 3C16.2 3 8.5 11.2 8.5 22.2C8.5 27.6 10.6 32.3 14.1 35.6C13.6 37.8 11.9 39.6 10.5 40.6C13.9 40.9 17.5 39.8 19.9 38.4C22.4 39.4 25.1 40 28 40C39.2 40 47 32.1 47 21.5C47 10.9 38.8 3 27.5 3Z"
              fill="#FFFFFF"
            />
            {/* Chữ "Zalo" màu xanh #0068FF căn giữa trong bong bóng trắng */}
            <text
              x="27.2"
              y="27.2"
              textAnchor="middle"
              fill="#0068FF"
              fontSize="14.5"
              fontWeight="800"
              fontFamily="Segoe UI, Arial, system-ui, sans-serif"
              letterSpacing="-0.4"
            >
              Zalo
            </text>
          </g>
          <rect x="2.5" y="2.5" width="43" height="43" rx="13.5" stroke="#0068FF" strokeOpacity="0.18" />
        </svg>
      );
    }
    case 'messenger':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          {/* Bong bóng chat Messenger màu xanh dương hiện tại (#0866FF) kèm đuôi góc dưới trái */}
          <path
            d="M24 4C12.73 4 4 12.26 4 23.4C4 29.22 6.39 34.26 10.28 37.74C10.61 38.03 10.8 38.44 10.82 38.88L10.93 42.44C10.97 43.58 12.14 44.32 13.18 43.86L17.16 42.1C17.5 41.95 17.87 41.92 18.23 42.02C20.06 42.52 22 42.8 24 42.8C35.27 42.8 44 34.54 44 23.4C44 12.26 35.27 4 24 4Z"
            fill="#0866FF"
          />
          {/* Tia sét trắng bo tròn đặc trưng */}
          <path
            d="M11.98 29.06L17.85 19.74C18.78 18.26 20.78 17.89 22.18 18.94L26.86 22.45C27.29 22.77 27.88 22.77 28.31 22.44L34.62 17.65C35.46 17.01 36.56 18.02 35.99 18.92L30.12 28.24C29.19 29.72 27.19 30.09 25.79 29.04L21.11 25.53C20.68 25.21 20.09 25.21 19.66 25.54L13.35 30.33C12.51 30.97 11.41 29.96 11.98 29.06Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'instagram': {
      // Dùng biểu tượng chính thức nếu nhóm đã đặt file tải từ trang tài nguyên thương hiệu của Meta vào
      // src/assets/platforms/ (instagram.svg hoặc instagram.png); chưa có file thì hiện huy hiệu chữ "IG".
      if (INSTAGRAM_ICON) {
        return <img src={INSTAGRAM_ICON} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
      }
      const gradId = `instagram-grad-${uid}`;
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#F59E0B" />
              <stop offset="0.5" stopColor="#E1306C" />
              <stop offset="1" stopColor="#7C3AED" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="44" height="44" rx="14" fill={`url(#${gradId})`} />
          <text
            x="24"
            y="30.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="17"
            fontWeight="800"
            fontFamily="Segoe UI, Arial, system-ui, sans-serif"
          >
            IG
          </text>
        </svg>
      );
    }
    case 'discord':
      return (
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="44" height="44" rx="14" fill="#5865F2" />
          <path
            d="M34.2 15.8C32.2 14.9 30.1 14.2 27.9 13.8C27.6 14.3 27.3 15 27.1 15.5C24.8 15.2 22.5 15.2 20.2 15.5C20 15 19.7 14.3 19.4 13.8C17.2 14.2 15.1 14.9 13.1 15.8C9.1 21.8 8 27.6 8.5 33.4C11.2 35.4 13.8 36.6 16.3 37.4C16.9 36.5 17.5 35.6 18 34.6C17.1 34.3 16.2 33.9 15.4 33.4C15.6 33.2 15.8 33.1 16 32.9C21 35.2 26.4 35.2 31.3 32.9C31.5 33.1 31.7 33.2 31.9 33.4C31.1 33.9 30.2 34.3 29.3 34.6C29.8 35.6 30.4 36.5 31 37.4C33.5 36.6 36.1 35.4 38.8 33.4C39.4 26.7 37.7 20.9 34.2 15.8ZM19.2 29.8C17.7 29.8 16.5 28.4 16.5 26.7C16.5 25 17.7 23.6 19.2 23.6C20.7 23.6 21.9 25 21.9 26.7C21.9 28.4 20.7 29.8 19.2 29.8ZM28.8 29.8C27.3 29.8 26.1 28.4 26.1 26.7C26.1 25 27.3 23.6 28.8 23.6C30.3 23.6 31.5 25 31.5 26.7C31.5 28.4 30.3 29.8 28.8 29.8Z"
            fill="#FFFFFF"
          />
        </svg>
      );
  }
}
