import React, { useState, useEffect } from 'react';
import { getDoc } from 'firebase/firestore';
import { doc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { User } from 'lucide-react';
import type { MediaAsset } from '../types/erp';

const mediaCache = new Map<string, string>();
const mediaListeners = new Set<() => void>();
const BANNER_PREVIEW_KEY = 'nsse_campus_banner_preview';

function notifyMediaListeners() {
  mediaListeners.forEach((cb) => cb());
}

export function clearMediaCache(assetId?: string) {
  if (assetId) mediaCache.delete(assetId);
  else mediaCache.clear();
  notifyMediaListeners();
}

export function setMediaCacheEntry(assetId: string, dataUrl: string) {
  mediaCache.set(assetId, dataUrl);
  notifyMediaListeners();
}

export function persistCampusBannerPreview(dataUrl: string | null) {
  try {
    if (dataUrl) localStorage.setItem(BANNER_PREVIEW_KEY, dataUrl);
    else localStorage.removeItem(BANNER_PREVIEW_KEY);
  } catch {
    // Ignore storage quota errors; Firestore remains authoritative
  }
  notifyMediaListeners();
}

export function getCampusBannerPreview(): string | null {
  try {
    return localStorage.getItem(BANNER_PREVIEW_KEY);
  } catch {
    return null;
  }
}

export function useMediaDataUrl(assetId?: string, fallbackUrl?: string): string | null {
  const [version, setVersion] = useState(0);
  const [url, setUrl] = useState<string | null>(() => {
    if (assetId && mediaCache.has(assetId)) return mediaCache.get(assetId)!;
    return fallbackUrl || null;
  });

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1);
    mediaListeners.add(onChange);
    return () => {
      mediaListeners.delete(onChange);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!assetId) {
      setUrl(fallbackUrl || null);
      return;
    }
    if (mediaCache.has(assetId)) {
      setUrl(mediaCache.get(assetId)!);
      return;
    }
    getDoc(doc(db, 'media_assets', assetId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as MediaAsset;
          if (data.dataUrl) {
            mediaCache.set(assetId, data.dataUrl);
            setUrl(data.dataUrl);
            return;
          }
        }
        setUrl(fallbackUrl || null);
      })
      .catch(() => {
        if (active) setUrl(fallbackUrl || null);
      });
    return () => {
      active = false;
    };
  }, [assetId, fallbackUrl, version]);

  return url;
}

export function MediaAvatar({
  assetId,
  alt,
  fallbackUrl,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-lg',
  label,
}: {
  assetId?: string;
  alt: string;
  fallbackUrl?: string;
  sizeClass?: string;
  roundedClass?: string;
  label?: string;
}) {
  const src = useMediaDataUrl(assetId, fallbackUrl);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (src && !broken) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${sizeClass} ${roundedClass} object-cover border border-slate-200 bg-white shrink-0`}
      />
    );
  }

  const initials = (label || alt || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center font-semibold text-xs shrink-0 select-none`}
      aria-label={alt}
    >
      {initials ? initials : <User className="w-4 h-4" />}
    </div>
  );
}
