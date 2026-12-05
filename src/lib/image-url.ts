import { z } from "zod";

const SINGLE_SUBDOMAIN_UFS_RE = /^[a-z0-9-]+\.ufs\.sh$/i;
const VERCEL_STORAGE_SUFFIX = ".vercel-storage.com";
const SAFE_LOCAL_IMAGE_PATH_RE =
  /^\/(?:images\/[a-zA-Z0-9._/-]+|[a-zA-Z0-9._-]+)\.(?:png|jpe?g|webp|gif|avif|svg)$/i;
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

/**
 * Checks that `raw` is a safe relative path to a bundled static image asset
 * under `public/` (e.g. `/book.png`), rejecting protocol-relative URLs,
 * backslashes, query strings, and path traversal segments.
 */
export function isSafeLocalImagePath(raw: string): boolean {
  return (
    SAFE_LOCAL_IMAGE_PATH_RE.test(raw) &&
    !raw.includes("..") &&
    !raw.includes("\\")
  );
}

/**
 * Checks whether `raw` can be rendered safely by `next/image`: either an
 * allowlisted remote image URL or a safe bundled local asset path.
 * Keep `isAllowedImageUrl` for validating new/replacement remote URLs and
 * server-side fetches.
 */
export function isRenderableImageSrc(raw: string): boolean {
  return isAllowedImageUrl(raw) || isSafeLocalImagePath(raw);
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

const ALLOWED_FETCHED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);
const MAX_FETCHED_IMAGE_BYTES = 2_000_000;
const FETCH_IMAGE_TIMEOUT_MS = 3_000;

/**
 * Fetches an allowlisted remote image with redirects disabled, strict MIME
 * checking, and a byte cap so downstream renderers (e.g. next/og) never follow
 * arbitrary redirects or fetch untrusted destinations.
 */
export async function fetchAllowedImageDataUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (!isAllowedImageUrl(rawUrl)) {
    return null;
  }

  let response: Response;
  try {
    response = await fetchImpl(rawUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_IMAGE_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!contentType || !ALLOWED_FETCHED_IMAGE_TYPES.has(contentType)) {
    return null;
  }

  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (
      Number.isFinite(parsedLength) &&
      parsedLength > MAX_FETCHED_IMAGE_BYTES
    ) {
      return null;
    }
  }

  try {
    let buffer: Buffer;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      const readAll = async (): Promise<Buffer | null> => {
        const { done, value } = await reader.read();
        if (done) {
          return Buffer.concat(chunks, totalBytes);
        }
        if (value && value.byteLength > 0) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_FETCHED_IMAGE_BYTES) {
            await reader.cancel();
            return null;
          }
          chunks.push(value);
        }
        return readAll();
      };
      let streamed: Buffer | null;
      try {
        streamed = await readAll();
      } finally {
        reader.releaseLock();
      }
      if (!streamed) {
        return null;
      }
      buffer = streamed;
    } else {
      buffer = Buffer.from(await response.arrayBuffer());
    }

    if (
      buffer.byteLength === 0 ||
      buffer.byteLength > MAX_FETCHED_IMAGE_BYTES
    ) {
      return null;
    }
    return `data:${contentType};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}
