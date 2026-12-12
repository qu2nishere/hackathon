import type { ReactNode } from 'react';
import { CATEGORY_LABEL } from '@/lib/constants';
import type { AnalyzeResponse, ImagePayload, ImageReport, LinkReport, Reason, RiskLevel, TextReport } from '@/lib/types';

// Server text goes through React (textContent), never innerHTML (AGENTS.md).

const PILL: Record<RiskLevel, { label: string; cls: string }> = {
  safe: { label: 'An toàn', cls: 'bg-forest-mint text-forest-deep ring-forest-leaf/30' },
  suspicious: { label: 'Đáng ngờ', cls: 'bg-amber-50 text-amber-800 ring-amber-300' },
  dangerous: { label: 'Nguy hiểm', cls: 'bg-rose-50 text-rose-800 ring-rose-300' },
};

const pct = (p: number) => `${Math.round(p * 100)}%`;

const UNVERIFIED = { label: 'Chưa xác minh', cls: 'bg-slate-100 text-slate-700 ring-slate-300' };

function LevelPill({ level, score, unverified }: { level: RiskLevel; score?: number; unverified?: boolean }) {
  // An unknown site with no strong warning is not "safe": nothing vouches for it.
  const meta = unverified && level === 'safe' ? UNVERIFIED : PILL[level];
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${meta.cls}`}>
      {meta.label}{score !== undefined ? ` · ${pct(score)}` : ''}
    </span>
  );
}

function Reasons({ reasons, max = 4 }: { reasons: Reason[]; max?: number }) {
  if (!reasons.length) return null;
  return (
    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] leading-snug">
      {reasons.slice(0, max).map((r, i) => <li key={`${r.code}-${i}`}>{r.message}</li>)}
    </ul>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="ui-card flex flex-col gap-2 p-3" aria-label={title}>
      <h3 className="text-[12.5px] font-bold text-forest-deep">
        {title}{count !== undefined ? ` (${count})` : ''}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[12px]">
      <span className="text-forest-muted">{label}</span>
      <span className="text-right font-semibold text-forest-ink">{children}</span>
    </div>
  );
}

function TextSection({ report }: { report: TextReport }) {
  return (
    <Section title="1. Nội dung tin nhắn">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-forest-muted">Mô hình ngôn ngữ (viSoBERT)</span>
        <LevelPill level={report.risk_level} score={report.risk_score} />
      </div>
      {report.model_used && report.scam_probability !== null ? (
        <Row label="Khả năng lừa đảo theo mô hình">{pct(report.scam_probability)}</Row>
      ) : (
        <p className="text-[12px] italic text-forest-muted">{report.skipped_reason ?? 'Mô hình không chạy.'}</p>
      )}
      {report.category !== 'none' && report.model_used && (
        <Row label="Phân loại">{CATEGORY_LABEL[report.category] ?? report.category}</Row>
      )}
      {report.flagged_excerpt && (
        <div className="text-[12px]" data-testid="flagged-excerpt">
          <p className="text-forest-muted">
            {`Đoạn đáng chú ý nhất (mô hình đọc riêng ${report.windows ?? 0} đoạn: từng tin và từng nhóm vài tin liền nhau)`}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-amber-50/80 p-2 font-mono text-[11.5px] text-forest-ink ring-1 ring-amber-200">
            {report.flagged_excerpt}
          </p>
        </div>
      )}
      {report.model_input && (
        <details className="text-[12px]">
          <summary className="cursor-pointer text-forest-muted">Văn bản đưa vào mô hình (link → urltoken)</summary>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-forest-paper/70 p-2 font-mono text-[11.5px] text-forest-ink">
            {report.model_input}
          </p>
        </details>
      )}
      <Reasons reasons={report.reasons} />
    </Section>
  );
}

function ImageCard({ report, image }: { report: ImageReport; image?: ImagePayload }) {
  const ai = report.ai_generated;
  return (
    <div className="rounded-xl border border-forest-line bg-white/70 p-2.5" data-testid={`image-report-${report.index}`}>
      <div className="flex items-start gap-2.5">
        {image && (
          <img
            src={`data:${image.mime};base64,${image.data}`}
            alt={`Ảnh ${report.index + 1}`}
            className="h-14 w-14 shrink-0 rounded-lg border border-forest-line object-cover"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-bold text-forest-ink">Ảnh {report.index + 1}</span>
            <LevelPill level={report.risk_level} score={report.risk_score} />
          </div>
          {report.text_scam_probability !== null ? (
            <Row label="Chữ trong ảnh → mô hình">{pct(report.text_scam_probability)}</Row>
          ) : (
            <p className="text-[11.5px] italic text-forest-muted">{report.skipped_reason ?? 'Không đọc chữ trong ảnh.'}</p>
          )}
          <Row label="Ảnh do AI tạo (CLIP)">
            {ai
              ? `${pct(ai.probability)} · ${ai.is_ai ? 'Có dấu hiệu' : 'Chưa đủ dấu hiệu'}`
              : 'Chưa có mô hình'}
          </Row>
          {report.links.length > 0 && <Row label="Link trong ảnh">{report.links.length}</Row>}
        </div>
      </div>
      {report.ocr_text && (
        <details className="mt-1.5 text-[12px]">
          <summary className="cursor-pointer text-forest-muted">Chữ đọc được trong ảnh</summary>
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-forest-paper/70 p-2 text-[11.5px] text-forest-ink">
            {report.ocr_text}
          </p>
          {report.model_input && report.model_input !== report.ocr_text && (
            <>
              <p className="mt-1.5 text-forest-muted">Văn bản đưa vào mô hình (link → urltoken)</p>
              <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-forest-paper/70 p-2 font-mono text-[11.5px] text-forest-ink">
                {report.model_input}
              </p>
            </>
          )}
        </details>
      )}
      <Reasons reasons={report.reasons} />
    </div>
  );
}

const sourceLabel = (l: LinkReport) => l.sources
  .map(s => (s.kind === 'message' ? 'Tin nhắn' : `Ảnh ${(s.image_index ?? 0) + 1}`))
  .join(', ');

function LinkCard({ link }: { link: LinkReport }) {
  return (
    <div className="rounded-xl border border-forest-line bg-white/70 p-2.5" data-testid="link-report">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[12.5px] font-bold text-forest-ink" title={link.url}>
          {link.domain || link.url}
        </span>
        <LevelPill level={link.risk_level} score={link.risk_score} unverified={link.verified === false} />
      </div>
      <Row label="Tìm thấy ở">{sourceLabel(link)}</Row>
      {link.final_url !== link.url && <Row label="Dẫn tới">{link.final_url}</Row>}
      {link.domain_age_days !== null && <Row label="Tuổi tên miền">{`${link.domain_age_days} ngày`}</Row>}
      <Reasons reasons={link.reasons} max={3} />
      {link.verified === false && link.risk_level === 'safe' && (
        <p className="text-[11.5px] italic text-forest-muted">
          Trang chưa có trong danh sách tên miền tin cậy. Chưa thấy dấu hiệu lừa đảo rõ ràng, nhưng chỉ mở nếu bạn biết người gửi.
        </p>
      )}
    </div>
  );
}

/** The three reports under the overall verdict: message text, each image, links. */
export function AnalysisReport({ result, images, cached }: {
  result: AnalyzeResponse;
  /** Images exactly as sent, to show thumbnails next to each image report. */
  images: ImagePayload[];
  cached?: boolean;
}) {
  const { text_report: text, image_reports: imgs = [], link_report: links = [] } = result;
  if (!text && !imgs.length && !links.length) return null;
  return (
    <div className="flex flex-col gap-2.5" data-testid="analysis-report">
      {cached && (
        <p className="text-[11px] italic text-forest-muted">
          Kết quả lấy lại từ lần kiểm tra trước: không lưu nội dung tin, chữ trong ảnh và địa chỉ link đầy đủ.
        </p>
      )}
      {text && <TextSection report={text} />}
      {imgs.length > 0 && (
        <Section title="2. Hình ảnh" count={imgs.length}>
          {imgs.map(r => <ImageCard key={r.index} report={r} image={images[r.index]} />)}
        </Section>
      )}
      {links.length > 0 && (
        <Section title="3. Đường link" count={links.length}>
          {[...links].sort((a, b) => b.risk_score - a.risk_score).map(l => <LinkCard key={l.url} link={l} />)}
        </Section>
      )}
    </div>
  );
}
