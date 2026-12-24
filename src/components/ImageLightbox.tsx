"use client";

import React, { useEffect, useState } from "react";
import { RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

const ZOOM_STEPS = [1, 1.5, 2, 2.5] as const;

interface ImageLightboxProps {
  open: boolean;
  src: string;
  alt: string;
  onClose: () => void;
}

export function ImageLightbox({ open, src, alt, onClose }: ImageLightboxProps) {
  const [zoomIndex, setZoomIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setZoomIndex(0);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "+" || event.key === "=") {
        setZoomIndex((prev) => Math.min(ZOOM_STEPS.length - 1, prev + 1));
      } else if (event.key === "-") {
        setZoomIndex((prev) => Math.max(0, prev - 1));
      } else if (event.key === "0") {
        setZoomIndex(0);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const scale = ZOOM_STEPS[zoomIndex];
  const canZoomOut = zoomIndex > 0;
  const canZoomIn = zoomIndex < ZOOM_STEPS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || "Xem ảnh phóng to"}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* Top Controls */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/90 px-4 py-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="min-w-0 truncate text-sm font-medium text-slate-100">
          {alt || "Hình minh họa"}
        </p>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={!canZoomOut}
            onClick={() => setZoomIndex((prev) => Math.max(0, prev - 1))}
            aria-label="Thu nhỏ"
            title="Thu nhỏ (-)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <span className="min-w-[3.5rem] text-center text-xs font-semibold tabular-nums text-slate-200">
            {Math.round(scale * 100)}%
          </span>

          <button
            type="button"
            disabled={!canZoomIn}
            onClick={() =>
              setZoomIndex((prev) => Math.min(ZOOM_STEPS.length - 1, prev + 1))
            }
            aria-label="Phóng to"
            title="Phóng to (+)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          {zoomIndex > 0 && (
            <button
              type="button"
              onClick={() => setZoomIndex(0)}
              aria-label="Đặt lại kích thước"
              title="Về 100% (0)"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ảnh phóng to"
            title="Đóng (Esc)"
            className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-900 transition-colors hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Image Stage */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
        <div
          className="inline-flex items-center justify-center rounded-xl bg-white p-2 shadow-elevated"
          onClick={(e) => {
            e.stopPropagation();
            setZoomIndex((prev) => (prev === 0 ? 1 : 0));
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            style={
              scale === 1
                ? undefined
                : {
                    width: `${Math.round(scale * 100)}%`,
                    maxWidth: "none",
                  }
            }
            className={`rounded-lg object-contain transition-transform duration-150 ${
              scale === 1
                ? "max-h-[80vh] max-w-[92vw] cursor-zoom-in"
                : "cursor-zoom-out"
            }`}
          />
        </div>
      </div>
    </div>
  );
}

interface ZoomableImageProps {
  src: string;
  alt?: string;
  className?: string;
  buttonClassName?: string;
}

export function ZoomableImage({
  src,
  alt = "Hình minh họa",
  className = "max-h-72 rounded-lg border border-slate-200 bg-white object-contain",
  buttonClassName = "",
}: ZoomableImageProps) {
  const [open, setOpen] = useState(false);

  if (!src) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Phóng to hình: ${alt}`}
        className={`group relative inline-block max-w-full cursor-zoom-in rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${buttonClassName}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={`${className} transition-colors group-hover:border-brand`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-xs font-medium text-white opacity-90 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ZoomIn className="h-3.5 w-3.5" />
          <span>Phóng to</span>
        </span>
      </button>

      <ImageLightbox
        open={open}
        src={src}
        alt={alt}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
