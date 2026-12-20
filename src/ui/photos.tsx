import { useEffect, useState } from 'react';
/** Anything shown as a thumbnail or in the lightbox: observation photos and attachments. */
export interface Viewable {
  blob: Blob;
  thumb: Blob | null;
  caption: string;
  fileName: string;
}

/** An object URL for a Blob, revoked when the Blob changes or the component unmounts. */
export function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(undefined);
    };
  }, [blob]);
  return url;
}

/** Photos carry the `photo` class: night mode shows them red-only and dimmed. */
export function Thumb({ photo, onOpen, size = 56 }: { photo: Viewable; onOpen?: () => void; size?: number }) {
  const url = useObjectUrl(photo.thumb ?? photo.blob);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="shrink-0 overflow-hidden rounded border border-border"
      style={{ width: size, height: size }}
      title={photo.caption || photo.fileName}
    >
      {url && (
        <img src={url} alt={photo.caption || photo.fileName} className="photo h-full w-full object-cover" />
      )}
    </button>
  );
}

/** Full-size photo viewer with arrow-key navigation. */
export function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Viewable[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const photo = photos[index];
  const url = useObjectUrl(photo?.blob);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') onIndex((index + 1) % photos.length);
      else if (e.key === 'ArrowLeft') onIndex((index - 1 + photos.length) % photos.length);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, photos.length, onIndex, onClose]);
  if (!photo) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-bg/95 p-6"
      onClick={onClose}
    >
      {url && (
        <img
          src={url}
          alt={photo.caption || photo.fileName}
          className="photo max-h-[85vh] max-w-full object-contain"
          onClick={(e) => e.stopPropagation()}
        />
      )}
      <div className="text-sm" data-testid="lightbox-caption">
        {index + 1} / {photos.length} · {photo.caption || photo.fileName}
      </div>
      <div className="text-xs text-muted">← → to browse, Esc to close</div>
    </div>
  );
}
