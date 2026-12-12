export const BADGE_CSS = `
:host { all: initial; }
.badge {
  font: 600 13px/1.25 "Inter", "Segoe UI", -apple-system, system-ui, sans-serif;
  border: 1px solid transparent;
  border-radius: 999px;
  padding: 3px 10px;
  cursor: pointer;
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: #ffffff;
  box-shadow: 0 1px 4px rgba(18, 41, 29, 0.14);
  transition: transform 120ms ease, filter 120ms ease;
}
.badge:hover { filter: brightness(0.96); }
.badge:active { transform: scale(0.97); }
.badge:focus-visible, .pop button:focus-visible { outline: 2.5px solid #16a34a; outline-offset: 2px; }
.safe { background: #15803d; }
.suspicious { background: #fef08a; color: #713f12; border-color: #facc15; }
.dangerous { background: #dc2626; }
.unknown, .loading { background: #64748b; }
.loading .icon { display: inline-block; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.pop {
  position: absolute;
  z-index: 2147483647;
  top: 32px;
  left: 0;
  width: 336px;
  max-width: 85vw;
  background: #ffffff;
  color: #12291d;
  border: 1px solid #d8ebe0;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(18, 41, 29, 0.16);
  font: 400 14px/1.5 "Inter", "Segoe UI", -apple-system, system-ui, sans-serif;
}
.pop-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 13px;
  background: #e6f7ec;
  border-bottom: 1px solid #d8ebe0;
}
.pop-head.dangerous { background: #fef2f2; color: #991b1b; border-bottom-color: #fecaca; }
.pop-head.suspicious { background: #fefce8; color: #713f12; border-bottom-color: #fde68a; }
.pop-head h4 { margin: 0; font-size: 14.5px; font-weight: 700; line-height: 1.3; }
.pop-body { padding: 12px 13px; }
.pop .cat {
  display: inline-block;
  background: #f5faf7;
  border: 1px solid #d8ebe0;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: #15803d;
  margin-bottom: 6px;
}
.pop ul { margin: 6px 0 0; padding-left: 18px; }
.pop li { margin: 4px 0; }
.pop .advice {
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 10px;
  padding: 9px 11px;
  margin-top: 10px;
  font-size: 13.5px;
  color: #713f12;
}
.pop .actions { display: flex; gap: 8px; margin-top: 12px; }
.pop button {
  font: 600 13px/1.2 "Inter", "Segoe UI", -apple-system, system-ui, sans-serif;
  border: 1px solid #d8ebe0;
  background: #ffffff;
  color: #12291d;
  border-radius: 9px;
  padding: 7px 12px;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.pop button:hover { background: #f5faf7; }
.pop button.primary { background: #16a34a; border-color: #16a34a; color: #ffffff; }
.pop button.primary:hover { background: #15803d; }
.pop button:disabled { opacity: 0.6; cursor: default; }

@media (prefers-reduced-motion: reduce) {
  .badge, .loading .icon, .pop button { animation: none !important; transition: none !important; }
}
`;
