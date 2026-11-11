# NEXT — session handoff

**State:** v1.0.0 was released but an independent review found that key capabilities cannot be operated from the UI (groups, grades/prices, exemptions, archive editing, several admin lists) plus settings with no effect. Phase 7 (repair) is open; Gate G5 is red again.
**Read first:** docs/review/REPAIR_REPORT.md, docs/review/FVM.md, docs/review/SETTINGS_MATRIX.md, AGENTS.md section 15.
**Current task:** T-100 (fresh-install journey + reachability contract, written red-first). Mandatory order: T-100, T-101, T-102, T-103, T-104, T-105, T-106, T-107, T-108, T-109, T-110, T-111, T-066, T-113, T-114, T-115, T-116, T-117, T-118, T-119, T-120.
**Rules:** a capability is implemented only if operable from the UI on an empty profile; no UI-only settings; fresh evidence only (docs/review/EVIDENCE/); never create or store a production license private key.
**Resume commands:** node scripts/progress.mjs · node scripts/gate.mjs G5 · npm run verify
