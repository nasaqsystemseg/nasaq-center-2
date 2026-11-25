import { useEffect, useState } from 'react';
import { invoke } from '@/services/api';
import { initials } from '@/lib/format';

/**
 * Student avatar with the photo loaded through IPC (the renderer never reads a
 * path) and the initials fallback the reference screens use (SPEC 8.3).
 */
const cache = new Map<string, string | null>();

export function StudentAvatar({
  studentId,
  photoPath,
  name,
  size = 40,
  testId,
}: {
  studentId: number;
  photoPath: string | null;
  name: string;
  size?: number;
  testId?: string;
}) {
  const [src, setSrc] = useState<string | null>(photoPath ? cache.get(photoPath) ?? null : null);

  useEffect(() => {
    let cancelled = false;
    if (!photoPath) {
      setSrc(null);
      return;
    }
    const cached = cache.get(photoPath);
    if (cached !== undefined) {
      setSrc(cached);
      return;
    }
    void invoke<{ dataUrl: string | null }>('students.photo', { id: studentId })
      .then((result) => {
        const dataUrl = result?.dataUrl ?? null;
        cache.set(photoPath, dataUrl);
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {
        cache.set(photoPath, null);
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId, photoPath]);

  const dimension = { width: size, height: size };

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        data-testid={testId}
        style={dimension}
        className="shrink-0 rounded-full border border-line object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-testid={testId ? `${testId}-initials` : undefined}
      style={{ ...dimension, fontSize: Math.max(10, Math.round(size / 3)) }}
      className="flex shrink-0 items-center justify-center rounded-full bg-neutral-bg font-bold text-ink-muted"
    >
      {initials(name)}
    </span>
  );
}
