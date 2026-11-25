import { PHOTO_MAX_EDGE } from './studentPhotos';

/**
 * Decodes a PNG/JPEG/WebP buffer with Electron's bundled decoder and returns a
 * PNG no larger than 512 px on its long edge. Decoding stays in the main
 * process: the renderer only sends bytes and never learns a path.
 *
 * Electron is imported lazily so pure-Node test runs can inject a decoder
 * instead of loading the GUI runtime.
 */
export async function normalizePhotoToPng(buffer: Buffer): Promise<Buffer> {
  const { nativeImage } = await import('electron');
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) throw new Error('INVALID_PHOTO');
  const { width, height } = image.getSize();
  if (width < 1 || height < 1) throw new Error('INVALID_PHOTO');
  const resized =
    width > PHOTO_MAX_EDGE || height > PHOTO_MAX_EDGE
      ? width >= height
        ? image.resize({ width: PHOTO_MAX_EDGE, quality: 'good' })
        : image.resize({ height: PHOTO_MAX_EDGE, quality: 'good' })
      : image;
  const png = resized.toPNG();
  if (!png.byteLength) throw new Error('INVALID_PHOTO');
  return png;
}
