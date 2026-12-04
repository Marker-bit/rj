import { z } from "zod";

const SINGLE_SUBDOMAIN_UFS_RE = /^[a-z0-9-]+\.ufs\.sh$/i;
const VERCEL_STORAGE_SUFFIX = ".vercel-storage.com";
const BASE64_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_BASE64_IMAGE_LENGTH = 6_000_000;

/**
 * Checks that a remote image URL matches the allowlisted hosts in next.config.js
 * and cannot target arbitrary internal/private hosts.
 */
export function isAllowedImageUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.username || url.password || url.port) {
    return false;
  }

  const host = url.hostname.toLowerCase();

  if (url.protocol === "https:") {
    if (host === "utfs.io" || host === "books.google.com") {
      return true;
    }
    if (SINGLE_SUBDOMAIN_UFS_RE.test(host)) {
      return true;
    }
    if (
      host.endsWith(VERCEL_STORAGE_SUFFIX) &&
      host.length > VERCEL_STORAGE_SUFFIX.length &&
      !host.startsWith(".") &&
      !host.includes("..")
    ) {
      return true;
    }
    return false;
  }

  if (url.protocol === "http:" && host === "books.google.com") {
    return true;
  }

  return false;
}

export function isBase64ImageDataUrl(raw: string): boolean {
  if (raw.length === 0 || raw.length > MAX_BASE64_IMAGE_LENGTH) {
    return false;
  }
  return BASE64_IMAGE_DATA_URL_RE.test(raw);
}

export const optionalImageUrlSchema = z
  .string()
  .optional()
  .refine((val) => !val || isAllowedImageUrl(val), {
    message: "Недопустимый URL изображения",
  });
