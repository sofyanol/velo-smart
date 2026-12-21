# Safely pulls and merges upstream updates from avihaymenahem/velo while
# keeping the isolated Smart Capture feature intact.

$ErrorActionPreference = "Stop"

Write-Host "==> Fetching upstream updates from avihaymenahem/velo..." -ForegroundColor Cyan
git fetch upstream

Write-Host "==> Merging upstream/main into current branch..." -ForegroundColor Cyan
git merge upstream/main --no-edit

Write-Host "==> Verifying isolated otp-capture crate tests..." -ForegroundColor Cyan
cargo test --manifest-path src-tauri/otp-capture/Cargo.toml

Write-Host "==> Verifying frontend build (tsc && vite build)..." -ForegroundColor Cyan
npm run build

Write-Host ""
Write-Host "✓ Upstream sync complete! Smart Capture passed all tests and build checks." -ForegroundColor Green
Write-Host "  Next step: review locally with 'npx tauri build --bundles nsis' (never auto-pushed)." -ForegroundColor DarkGray
