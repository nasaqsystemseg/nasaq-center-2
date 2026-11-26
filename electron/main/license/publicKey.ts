/**
 * Ed25519 public key (SPKI DER, base64).
 *
 * Re-keyed for 1.1.1 (C-041): the development pair that predates T-110 lost its
 * private half, so the keygen tool could not issue a key this build accepts.
 * The matching development private key lives only in the gitignored
 * `artifacts/dev-keys/` folder; production builds must rotate it offline
 * (`docs/RELEASE_KEY_ROTATION.md`) and `scripts/check-release-key.mjs` keeps
 * refusing the development fingerprint.
 */
export const LICENSE_PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEA5YPjNZEeQzql1y7MaYPmCAtRFzPwcU4R80Orsfus59k=';
