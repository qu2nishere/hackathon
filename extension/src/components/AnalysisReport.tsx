import type { ReactNode } from 'react';
import {
  AlertTriangleIcon,
  ChatBubbleIcon,
  ImageIcon,
  InfoCircleIcon,
  LinkIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparkleIcon,
} from '@/components/Icons';
import type { AnalyzeResponse, ImagePayload, ImageReport, LinkReport, Reason, RiskLevel, TextReport } from '@/lib/types';

// Server text goes through React (textContent), never innerHTML (AGENTS.md).

type DisplayStatus = RiskLevel | 'unverified';

const STATUS_META: Record<DisplayStatus, { label: string; cls: string }> = {
  safe: { label: 'An toàn', cls: 'bg-forest-mint text-forest-deep ring-forest-leaf/30' },
  unverified: { label: 'Chưa xác minh', cls: 'bg-slate-100 text-slate-700 ring-slate-300' },
  suspicious: { label: 'Cần cảnh giác', cls: 'bg-amber-100 text-amber-900 ring-amber-300' },
  dangerous: { label: 'Nguy hiểm', cls: 'bg-rose-100 text-rose-800 ring-rose-300' },
};

function StatusBadge({ level, unverified }: { level: RiskLevel; unverified?: boolean }) {
  // An unknown site with no strong warning is not "safe": nothing vouches for it.
  const status: DisplayStatus = unverified && level === 'safe' ? 'unverified' : level;
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ${meta.cls}`}>
      {status === 'safe' && <ShieldCheckIcon size={12} strokeWidth={2.2} />}
      {status === 'unverified' && <InfoCircleIcon size={12} strokeWidth={2.2} />}
      {status === 'suspicious' && <AlertTriangleIcon size={12} strokeWidth={2.2} />}
      {status === 'dangerous' && <ShieldAlertIcon size={12} strokeWidth={2.2} />}
      <span>{meta.label}</span>
    </span>
  );
}

/** Replace internal link placeholder with plain Vietnamese for everyday readers. */
function humanizeExcerpt(text: string): string {
  return text.replace(/\burltoken\b/gi, '[đường link]');
}

/** Trim noisy parenthetical model confidence like "(độ tin cậy 82%)" or "(88%)" for plain readability. */
function humanizeReason(message: string): string {
  return message
    .replace(/\s*\(độ tin cậy \d+%\)/gi, '')
    .replace(/\s*\(\d+%\)/g, '')
    .trim();
}

function ReasonsList({ reasons, max = 4 }: { reasons: Reason[]; max?: number }) {
  if (!reasons.length) return null;
  const shown = reasons
    .map((r) => ({ key: `${r.code}-${r.message}`, text: humanizeReason(r.message) }))
    .filter((r) => r.text.length > 0)
    .slice(0, max);
  if (!shown.length) return null;
  return (
    <ul className="mt-1.5 space-y-1 text-[12.5px] leading-snug text-forest-ink">
      {shown.map((r) => (
        <li key={r.key} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-forest-muted/70" />
          <span>{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

function ReportGroup({ icon, title, count, children }: {
  icon: ReactNode;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="ui-card overflow-hidden" aria-label={title}>
      <div className="flex items-center justify-between gap-2 border-b border-forest-line bg-forest-surface/75 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-[13px] font-bold text-forest-ink">
          <span className="text-forest-deep">{icon}</span>
          <h3>{title}</h3>
        </div>
        {count !== undefined && (
          <span className="tabular-nums rounded-full bg-white px-2 py-0.5 text-[11.5px] font-semibold text-forest-muted ring-1 ring-forest-line">
            {count}
          </span>
        )}
      </div>
      <div className="divide-y divide-forest-line/75">{children}</div>
    </section>
  );
}

function TextDetail({ report }: { report: TextReport }) {
  const onlyLinks = Boolean(report.skipped_reason && /chỉ có link/i.test(report.skipped_reason));

  return (
    <ReportGroup icon={<ChatBubbleIcon size={15} />} title="Nội dung tin nhắn">
      <div className="space-y-2 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-medium text-forest-muted">Đánh giá lời nhắn</span>
          <StatusBadge level={report.risk_level} />
        </div>

        {onlyLinks && (
          <p className="text-[12.5px] leading-relaxed text-forest-muted">
            Tin nhắn này chỉ chứa đường link. Hãy xem phần kiểm tra đường link bên dưới.
          </p>
        )}

        {report.flagged_excerpt && (
          <div className="space-y-1" data-testid="flagged-excerpt">
            <p className="text-[12px] font-semibold text-amber-900">Đoạn tin nhắn đáng chú ý nhất</p>
            <p className="whitespace-pre-wrap break-words rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12.5px] leading-relaxed text-forest-ink">
              {humanizeExcerpt(report.flagged_excerpt)}
            </p>
          </div>
        )}

        <ReasonsList reasons={report.reasons} />

        {!onlyLinks && !report.flagged_excerpt && report.reasons.length === 0 && (
          <p className="text-[12.5px] leading-relaxed text-forest-muted">
            Không phát hiện từ ngữ hay kịch bản lừa đảo quen thuộc trong tin nhắn này.
          </p>
        )}
      </div>
    </ReportGroup>
  );
}

function ImageDetailRow({ report, image }: { report: ImageReport; image?: ImagePayload }) {
  const aiFlagged = Boolean(report.ai_generated?.is_ai);
  // Avoid repeating AI note twice if server already added IMAGE_AI_GENERATED reason.
  const hasAiReason = report.reasons.some((r) => r.code === 'IMAGE_AI_GENERATED');

  return (
    <div className="space-y-2 p-3.5" data-testid={`image-report-${report.index}`}>
      <div className="flex items-start gap-3">
        {image && (
          <img
            src={`data:${image.mime};base64,${image.data}`}
            alt={`Ảnh ${report.index + 1}`}
            className="h-14 w-14 shrink-0 rounded-xl border border-forest-line object-cover"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-forest-ink">Ảnh {report.index + 1}</span>
            <StatusBadge level={report.risk_level} />
          </div>

          {report.links.length > 0 && (
            <p className="text-[12px] text-forest-muted">
              Tìm thấy {report.links.length} đường link trong ảnh (xem mục Đường link bên dưới).
            </p>
          )}

          {aiFlagged && !hasAiReason && (
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-forest-surface px-2.5 py-1 text-[12px] font-medium text-forest-ink">
              <SparkleIcon size={13} className="text-forest-deep" />
              <span>Ảnh có dấu hiệu được tạo bằng trí tuệ nhân tạo (AI)</span>
            </div>
          )}

          {report.reasons.length === 0 && !aiFlagged && report.links.length === 0 && (
            <p className="text-[12.5px] text-forest-muted">
              Chưa phát hiện dấu hiệu lừa đảo trong hình ảnh này.
            </p>
          )}
        </div>
      </div>

      <ReasonsList reasons={report.reasons} />

      {report.ocr_text && (
        <details className="pt-0.5 text-[12.5px]">
          <summary className="cursor-pointer select-none font-medium text-forest-deep hover:underline">
            Xem chữ đọc được trong ảnh
          </summary>
          <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl bg-forest-paper px-3 py-2 text-[12.5px] leading-relaxed text-forest-ink">
            {report.ocr_text}
          </p>
        </details>
      )}
    </div>
  );
}

function sourceLabel(link: LinkReport): string {
  return link.sources
    .map((s) => (s.kind === 'message' ? 'Trong tin nhắn' : `Trong ảnh ${(s.image_index ?? 0) + 1}`))
    .join(' · ');
}

function redirectHost(url: string, finalUrl: string): string | null {
  if (!finalUrl || finalUrl === url) return null;
  try {
    const a = new URL(url).hostname;
    const b = new URL(finalUrl).hostname;
    return a !== b ? b : null;
  } catch {
    return null;
  }
}

function LinkDetailRow({ link }: { link: LinkReport }) {
  const unverifiedSafe = link.verified === false && link.risk_level === 'safe';
  const targetHost = redirectHost(link.url, link.final_url);

  return (
    <div className="space-y-1.5 p-3.5" data-testid="link-report">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-bold text-forest-ink" title={link.url}>
            {link.domain || link.url}
          </div>
          <div className="mt-0.5 text-[12px] text-forest-muted">{sourceLabel(link)}</div>
        </div>
        <StatusBadge level={link.risk_level} unverified={link.verified === false} />
      </div>

      {targetHost && (
        <p className="text-[12px] text-forest-muted">
          Chuyển hướng đến trang: <strong className="font-semibold text-forest-ink">{targetHost}</strong>
        </p>
      )}

      {link.domain_age_days !== null && link.domain_age_days < 90 && (
        <p className="text-[12px] font-medium text-amber-900">
          Trang web mới tạo gần đây (khoảng {link.domain_age_days} ngày)
        </p>
      )}

      <ReasonsList reasons={link.reasons} max={3} />

      {link.risk_level === 'dangerous' && (
        <p className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-[12px] font-medium text-rose-900">
          Tuyệt đối không bấm vào đường link này.
        </p>
      )}

      {link.risk_level === 'suspicious' && (
        <p className="rounded-xl bg-amber-50 px-2.5 py-1.5 text-[12px] font-medium text-amber-900">
          Không nhập mật khẩu, mã OTP hay thông tin tài khoản trên trang này.
        </p>
      )}

      {unverifiedSafe && (
        <p className="text-[12px] leading-snug text-forest-muted">
          Trang web này chưa nằm trong danh sách quen thuộc. Chỉ mở nếu bạn thật sự biết rõ người gửi.
        </p>
      )}
    </div>
  );
}

/** Chi tiết dễ hiểu theo từng phần (nội dung tin nhắn, hình ảnh, đường link) — không hiển thị thông số kỹ thuật. */
export function AnalysisReport({ result, images, cached }: {
  result: AnalyzeResponse;
  /** Images exactly as sent, to show thumbnails next to each image report. */
  images: ImagePayload[];
  cached?: boolean;
}) {
  const { text_report: text, image_reports: imgs = [], link_report: links = [] } = result;
  if (!text && !imgs.length && !links.length) return null;

  // Show the text detail block when it adds new information (long-chat excerpt, multi-part breakdown, or link-only note).
  const showTextGroup = Boolean(
    text && (text.flagged_excerpt || imgs.length > 0 || links.length > 0 || (text.skipped_reason && /chỉ có link/i.test(text.skipped_reason))),
  );

  if (!showTextGroup && !imgs.length && !links.length && !cached) return null;

  return (
    <div className="flex flex-col gap-3" data-testid="analysis-report">
      {showTextGroup && text && <TextDetail report={text} />}

      {imgs.length > 0 && (
        <ReportGroup icon={<ImageIcon size={15} />} title="Hình ảnh đi kèm" count={imgs.length}>
          {imgs.map((r) => (
            <ImageDetailRow key={r.index} report={r} image={images[r.index]} />
          ))}
        </ReportGroup>
      )}

      {links.length > 0 && (
        <ReportGroup icon={<LinkIcon size={15} />} title="Đường link tìm thấy" count={links.length}>
          {[...links]
            .sort((a, b) => b.risk_score - a.risk_score)
            .map((l) => (
              <LinkDetailRow key={l.url} link={l} />
            ))}
        </ReportGroup>
      )}

      {cached && (
        <p className="text-center text-[11.5px] text-forest-muted">
          Kết quả được lấy lại từ lần kiểm tra trước trong phiên này.
        </p>
      )}
    </div>
  );
}
