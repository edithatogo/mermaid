# Historical evidence versions

The earlier probe and review remain available as exact original bytes in
`before-lint-maintenance-20270102.json`, together with their original
`sha256.json` inventory and source commit. Each embedded file records its path,
UTF-8 contents and SHA-256. Those original versions are the inputs bound by the
earlier review and remediation receipts. The receipts themselves are unchanged.

`evidence-versions-20270102.json` maps those originals to the maintained working
copies. The probe now follows the existing lint rules and is included in the
existing TypeScript lint project. Its only source changes add braces, use a
typed non-null selector, replace console output with the same newline-terminated
standard output, and apply formatting. The review has formatting changes only.
No prior execution result is reassigned to these changed copies, and this
maintenance does not establish production acceptance.

To recover an original, read its entry in the snapshot, encode `content` as UTF-8
and verify the recorded SHA-256 before writing it to a separate recovery
directory at the recorded relative path. The original inventory still verifies
the archived originals and every untouched artifact. The current parent
`sha256.json` verifies the maintained copies and this version record.
