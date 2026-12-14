import { useState } from "react";
import { Download, ExternalLink, RotateCcw, Send, Trash2 } from "lucide-react";

import { useCopy, useToast } from "../context/ToastContext.tsx";
import { api } from "../lib/api.ts";
import { cx } from "../lib/cx.ts";
import { APP_URLS } from "../lib/routes.js";
import { safeHref } from "../lib/safeUrl.js";
import { OwnerOnly } from "../lib/sharedView.tsx";
import type { Job } from "../lib/types.ts";
import { CopyIcon } from "./Icons.tsx";
import { CARD } from "./ui.ts";

interface NewsPost {
  id: string;
  title: string;
  caption: string;
  image: { file: string; width: number; height: number; alt: string; credit: string; page?: string; illustrative?: boolean } | null;
  sources: { name: string; url: string }[];
  removed?: boolean;
  developing?: boolean;
}

/** Where Social imports a batch (shared contract): its import page with the run and a 48 h token. */
const SOCIAL = (APP_URLS as Record<string, string | null>).social;

/** "Tin tức hôm nay" result: each post (image, caption, sources to check), remove / restore, then one hand-off to Social. */
export default function NewsResult({ job }: { job: Job }) {
  const [posts, setPosts] = useState<NewsPost[]>(job.news?.posts ?? []);
  const [sending, setSending] = useState(false);
  const toast = useToast();
  const copy = useCopy();
  const kept = posts.filter((p) => !p.removed);

  async function toggle(p: NewsPost) {
    try {
      const { news } = await api(`/jobs/${job.id}/news/${p.id}`, { method: "PUT", body: { removed: !p.removed } });
      setPosts(news.posts);
    } catch (e: any) {
      toast(e.message);
    }
  }

  async function send() {
    if (!SOCIAL) return;
    setSending(true);
    try {
      const { token } = await api(`/content/runs/${job.id}/social-token`);
      window.location.href = `${SOCIAL}/posts/import?${new URLSearchParams({ from: "content", run: job.id, token })}`;
    } catch (e: any) {
      toast(e.message);
      setSending(false);
    }
  }

  return (
    <div className="grid gap-4">
      <OwnerOnly>
        <div className={cx(CARD, "flex flex-wrap items-center justify-between gap-3 px-5 py-4")}>
          <div className="grid gap-0.5">
            <b className="text-[15px] font-semibold">{`${kept.length} bài sẵn sàng`}</b>
            <small className="text-[13px] text-ink-subtle">Kiểm tra nguồn từng bài, bỏ bài không muốn đăng, rồi gửi sang Skipli Social để lên lịch và đăng.</small>
          </div>
          {SOCIAL ? (
            <button type="button" className="btn primary" onClick={send} disabled={sending || !kept.length}>
              <Send size={16} aria-hidden="true" />
              {sending ? "Đang mở Skipli Social…" : "Gửi sang Social"}
            </button>
          ) : (
            <small className="max-w-[340px] text-[13px] text-ink-subtle">Chưa nối với Skipli Social nên chưa gửi được. Bạn vẫn có thể sao chép caption và tải ảnh từng bài.</small>
          )}
        </div>
      </OwnerOnly>

      {posts.map((p, i) => (
        <article key={p.id} className={cx(CARD, "grid grid-cols-[minmax(0,280px)_minmax(0,1fr)] gap-5 p-4 phone:grid-cols-1", p.removed && "opacity-55")}>
          <div className="grid content-start gap-2">
            {p.image ? (
              <>
                <img className="w-full rounded-lg border border-line" src={`/media/images/${p.image.file}`} alt={p.image.alt} style={{ aspectRatio: `${p.image.width} / ${p.image.height}` }} loading="lazy" />
                <small className="text-[12px] text-ink-subtle">
                  {p.image.credit}
                  {p.image.page && (
                    <>
                      {" · "}
                      <a href={safeHref(p.image.page)} target="_blank" rel="noopener noreferrer">Giấy phép ảnh</a>
                    </>
                  )}
                </small>
              </>
            ) : (
              <div className="grid aspect-[4/5] place-items-center rounded-lg border border-dashed border-line bg-sunken p-4 text-center text-[13px] text-ink-subtle">
                Chưa tìm được ảnh có giấy phép tự do cho tin này. Hãy thêm ảnh của bạn khi đăng.
              </div>
            )}
          </div>
          <div className="grid min-w-0 content-start gap-3">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="m-0 text-[16px] leading-snug font-semibold">
                <span className="text-ink-subtle">{i + 1}. </span>
                <span translate="no">{p.title}</span>
              </h3>
              {p.removed && <span className="rounded-full bg-sunken px-2 py-0.5 text-[12px] text-ink-muted">Đã bỏ</span>}
              {p.developing && !p.removed && <span className="rounded-full bg-sunken px-2 py-0.5 text-[12px] text-ink-muted">Đang diễn biến</span>}
            </header>
            <p className="m-0 text-[14px] leading-relaxed whitespace-pre-wrap" translate="no">{p.caption}</p>
            {p.sources.length > 0 && (
              <div className="grid gap-1">
                <small className="text-[12px] font-semibold tracking-[.04em] text-ink-subtle uppercase">Nguồn để kiểm tra</small>
                <ul className="m-0 grid list-none gap-1 p-0 text-[13px]">
                  {p.sources.map((s) => (
                    <li key={s.url}>
                      <a className="inline-flex items-center gap-1" href={safeHref(s.url)} target="_blank" rel="noopener noreferrer">
                        {s.name}
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <OwnerOnly>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn small" onClick={() => copy(p.caption)}><CopyIcon />Sao chép caption</button>
                {p.image && <a className="btn small" href={`/media/images/${p.image.file}`} download={`news-${i + 1}.png`}><Download size={14} aria-hidden="true" />Tải ảnh</a>}
                <button type="button" className="btn small" onClick={() => toggle(p)}>
                  {p.removed ? <RotateCcw size={14} aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                  {p.removed ? "Giữ lại bài này" : "Bỏ bài này"}
                </button>
              </div>
            </OwnerOnly>
          </div>
        </article>
      ))}
    </div>
  );
}
