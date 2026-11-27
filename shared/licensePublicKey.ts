/**
 * The Ed25519 public key this build trusts, shared by the app verifier and the
 * keygen tool so the two can never drift apart.
 *
 * Only the public half is in the repository. The matching development private
 * key lives in the gitignored `artifacts/dev-keys/` folder (C-041); production
 * builds must rotate it offline (`docs/RELEASE_KEY_ROTATION.md`).
 *
 * `LICENSE_PUBLIC_KEY_FINGERPRINT` is the first 16 hex characters of
 * SHA-256 over the SPKI DER bytes, printed in the keygen so an operator can
 * confirm the imported file belongs to this build (B-022).
 */
export const LICENSE_PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEA5YPjNZEeQzql1y7MaYPmCAtRFzPwcU4R80Orsfus59k=';

export const LICENSE_PUBLIC_KEY_FINGERPRINT = 'F927B2B9BA968C77';

export function keyPairMatchesBuild(publicKeyB64: string): boolean {
  return publicKeyB64.trim() === LICENSE_PUBLIC_KEY_B64;
}
