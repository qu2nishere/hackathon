export const BADGE_CSS = `
:host { all: initial; }
.badge { font: 600 12px/1.2 system-ui, sans-serif; border: 0; border-radius: 999px; padding: 2px 8px;
  cursor: pointer; display: inline-flex; gap: 4px; align-items: center; color: #fff; }
.safe { background: #16a34a; } .suspicious { background: #f59e0b; color: #111827; }
.dangerous { background: #dc2626; } .unknown, .loading { background: #9ca3af; }
.loading .icon { display: inline-block; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.pop { position: absolute; z-index: 2147483647; top: 24px; left: 0; width: 320px; max-width: 80vw;
  background: #fff; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px;
  box-shadow: 0 10px 30px rgba(0,0,0,.15); font: 13px/1.45 system-ui, sans-serif; }
.pop h4 { margin: 0 0 6px; font-size: 14px; }
.pop ul { margin: 6px 0; padding-left: 18px; }
.pop .advice { background: #fef3c7; border-radius: 8px; padding: 8px; margin-top: 8px; }
.pop .actions { display: flex; gap: 8px; margin-top: 10px; }
.pop button { font: inherit; border: 1px solid #d1d5db; background: #f9fafb; border-radius: 8px; padding: 4px 10px; cursor: pointer; }
`;
