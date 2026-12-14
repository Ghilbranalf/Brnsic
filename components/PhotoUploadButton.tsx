"use client";

import { useRef, useState } from "react";
import { preparePhotoUpload } from "@/lib/profile-photo";

export default function PhotoUploadButton({ label, onUpload }: {
  label: string;
  onUpload: (photo: Blob) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="mt-2.5">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={isSaving}
        aria-busy={isSaving}
        className="min-h-11 rounded-full border border-white/20 bg-black/25 px-4 text-xs font-bold text-white transition hover:bg-white/15 disabled:opacity-60"
      >
        {isSaving ? "Menyimpan foto…" : label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={label}
        hidden
        onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file || isSaving) return;

          setIsSaving(true);
          setError("");
          try {
            await onUpload(await preparePhotoUpload(file));
          } catch (error) {
            setError(error instanceof Error ? error.message : "Foto gagal disimpan. Coba lagi.");
          } finally {
            setIsSaving(false);
          }
        }}
      />
      {error && <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>}
    </div>
  );
}
