export const MAX_CONTENT_IMAGE_BYTES = 4 * 1024 * 1024;
export const CONTENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const CONTENT_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif';

export function validateContentImage(file: { size: number; type: string }) {
  if (!CONTENT_IMAGE_TYPES.includes(file.type)) {
    return 'Elige una imagen JPG, PNG, WebP o GIF. Si está en HEIC, conviértela a JPG primero.';
  }
  if (!file.size) return 'La imagen está vacía. Elige otro archivo.';
  if (file.size > MAX_CONTENT_IMAGE_BYTES) return 'La imagen debe pesar como máximo 4 MB.';
  return null;
}

// Validate the actual bytes as well as the browser-provided MIME type.
export function contentImageExtension(type: string, bytes: Uint8Array): string | null {
  const startsWith = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (type === 'image/jpeg' && startsWith([0xff, 0xd8, 0xff])) return 'jpg';
  if (type === 'image/png' && startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (type === 'image/gif' && (startsWith([71, 73, 70, 56, 55, 97]) || startsWith([71, 73, 70, 56, 57, 97]))) return 'gif';
  if (type === 'image/webp' && startsWith([82, 73, 70, 70]) && bytes.length >= 12 &&
    [87, 69, 66, 80].every((byte, index) => bytes[index + 8] === byte)) return 'webp';
  return null;
}
