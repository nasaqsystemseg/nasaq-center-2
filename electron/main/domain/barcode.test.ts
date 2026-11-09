import { describe, expect, it } from 'vitest';
import { toBuffer } from 'bwip-js/node';
import pkg from 'pngjs';
import {
  BinaryBitmap,
  BarcodeFormat,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';

const { PNG } = pkg;

/** Renders the same options the UI Barcode component uses and decodes the result. */
async function renderAndDecode(text: string, bcid: 'code128' | 'qrcode'): Promise<{ value: string; format: BarcodeFormat }> {
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    toBuffer(
      {
        bcid,
        text,
        scale: 2,
        includetext: false,
        backgroundcolor: 'FFFFFF',
        paddingwidth: 2,
        paddingheight: 2,
        ...(bcid === 'qrcode' ? {} : { height: 10 }),
      },
      (error, png) => (error ? reject(error) : resolve(png)),
    );
  });
  const image = PNG.sync.read(buffer);
  const luminance = new Uint8ClampedArray(image.width * image.height);
  for (let i = 0; i < luminance.length; i += 1) {
    luminance[i] = (image.data[i * 4]! + image.data[i * 4 + 1]! + image.data[i * 4 + 2]!) / 3;
  }
  const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, image.width, image.height)));
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [bcid === 'qrcode' ? BarcodeFormat.QR_CODE : BarcodeFormat.CODE_128]],
  ]);
  const result = new MultiFormatReader().decode(bitmap, hints);
  return { value: result.getText(), format: result.getBarcodeFormat() };
}

describe('barcode — scannability', () => {
  it('renders a Code 128 barcode that decodes back to the student code', async () => {
    const decoded = await renderAndDecode('1001', 'code128');
    expect(decoded.value).toBe('1001');
    expect(decoded.format).toBe(BarcodeFormat.CODE_128);
  });

  it('keeps six-digit codes intact', async () => {
    const decoded = await renderAndDecode('123456', 'code128');
    expect(decoded.value).toBe('123456');
  });

  it('renders a scannable QR code with the same payload', async () => {
    const decoded = await renderAndDecode('1001', 'qrcode');
    expect(decoded.value).toBe('1001');
    expect(decoded.format).toBe(BarcodeFormat.QR_CODE);
  });
});
