/**
 * Ed25519 public key (SPKI DER, base64) trusted by this build.
 *
 * The value lives in `shared/licensePublicKey.ts` so the keygen tool can check
 * the key it signs with against the exact key the app verifies (B-022).
 * Re-keyed for 1.1.1 (C-041); production builds must rotate it offline
 * (`docs/RELEASE_KEY_ROTATION.md`) and `scripts/check-release-key.mjs` keeps
 * refusing the development fingerprint.
 */
export { LICENSE_PUBLIC_KEY_B64 } from '../../../shared/licensePublicKey';
