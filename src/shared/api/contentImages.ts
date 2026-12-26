import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@core/auth/supabase-user';
import { getAdminSupabase } from '@core/api/supabase.admin';
import { rateLimitByIdentifier } from '@core/api/rateLimit';
import { CONTENT_IMAGE_TYPES, MAX_CONTENT_IMAGE_BYTES, contentImageExtension, validateContentImage } from '@shared/lib/contentImage';

const BUCKET = 'content-images';
const json = (body: object, status: number) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

export async function POST(request: Request) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return json({ error: 'Inicia sesión para subir una imagen.' }, 401);
    const limited = await rateLimitByIdentifier({
      keyPrefix: 'content-image-upload', identifier: userId, limit: 20, windowMs: 60 * 60 * 1000,
      message: 'Alcanzaste el límite de imágenes por hora. Inténtalo más tarde.',
    });
    if (limited) return limited;
    if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
      return json({ error: 'Selecciona una imagen para subir.' }, 400);
    }
    if (Number(request.headers.get('content-length')) > MAX_CONTENT_IMAGE_BYTES + 64 * 1024) {
      return json({ error: 'La imagen debe pesar como máximo 4 MB.' }, 413);
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json({ error: 'No pudimos leer el archivo. Vuelve a seleccionarlo.' }, 400);
    }
    const file = form.get('image');
    if (!(file instanceof File)) return json({ error: 'Selecciona una imagen para subir.' }, 400);
    const validationError = validateContentImage(file);
    if (validationError) return json({ error: validationError }, file.size > MAX_CONTENT_IMAGE_BYTES ? 413 : 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extension = contentImageExtension(file.type, bytes);
    if (!extension) return json({ error: 'El archivo no corresponde a una imagen válida.' }, 400);

    const supabase = getAdminSupabase();
    const { data: bucket, error: bucketError } = await supabase.storage.getBucket(BUCKET);
    if (!bucket) {
      // Provision this dedicated bucket on first upload, as with team avatars.
      if (bucketError && Number(bucketError.statusCode) !== 404 && !/not found/i.test(bucketError.message)) throw bucketError;
      const { error } = await supabase.storage.createBucket(BUCKET, {
        public: true, fileSizeLimit: MAX_CONTENT_IMAGE_BYTES, allowedMimeTypes: CONTENT_IMAGE_TYPES,
      });
      if (error && Number(error.statusCode) !== 409 && !/already exists/i.test(error.message)) throw error;
    } else if (!bucket.public) {
      throw new Error('Content image bucket is not public');
    }
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
      contentType: file.type, cacheControl: '31536000', upsert: false,
    });
    if (error) throw error;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return json({ url: data.publicUrl }, 201);
  } catch (error) {
    console.error('Content image upload failed:', error);
    return json({ error: 'No pudimos subir la imagen. Inténtalo nuevamente.' }, 500);
  }
}
