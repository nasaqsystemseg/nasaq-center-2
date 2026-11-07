export interface EnvelopeOk<T> {
  ok: true;
  data: T;
}
export interface EnvelopeErr {
  ok: false;
  error: { code: string; message: string };
}
export type Envelope<T> = EnvelopeOk<T> | EnvelopeErr;
