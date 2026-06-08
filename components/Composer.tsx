"use client";
import { useRef, useState } from "react";

export type OutImage = { media_type: string; data: string; preview: string };

export default function Composer({
  onSend,
  disabled,
}: {
  onSend: (text: string, image?: OutImage) => void;
  disabled?: boolean;
}) {
  const [v, setV] = useState("");
  const [img, setImg] = useState<OutImage | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const dataUrl = String(r.result);
      const m = dataUrl.match(/^data:(.+?);base64,(.*)$/);
      if (m) setImg({ media_type: m[1], data: m[2], preview: dataUrl });
    };
    r.readAsDataURL(f);
    e.target.value = "";
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = v.trim();
    if ((!t && !img) || disabled) return;
    setV("");
    const sent = img;
    setImg(null);
    onSend(t, sent ?? undefined);
  }

  return (
    <form className="composer" onSubmit={submit}>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
      <button type="button" className="cam" title="拍照 / 选图" onClick={() => fileRef.current?.click()}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2l1.2-1.8a1 1 0 0 1 .83-.45h6.94a1 1 0 0 1 .83.45L17.5 7h2A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-9Z" />
          <circle cx="12" cy="12.5" r="3.2" />
        </svg>
      </button>
      {img && (
        <div className="attach">
          <img src={img.preview} alt="" />
          <button type="button" className="x" onClick={() => setImg(null)} aria-label="移除">
            ×
          </button>
        </div>
      )}
      <input
        className="field"
        placeholder={img ? "加一句话…（可选）" : "说点什么，或拍张照…"}
        value={v}
        onChange={(e) => setV(e.target.value)}
        disabled={disabled}
      />
      <button type="submit" className="send" disabled={disabled || (!v.trim() && !img)} aria-label="发送">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19V5" />
          <path d="m6 11 6-6 6 6" />
        </svg>
      </button>
    </form>
  );
}
