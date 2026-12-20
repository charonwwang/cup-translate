set -euo pipefail
# Only the CLI's direct tray lookup needs a target path outside Cargo.
tray_dir="PKG_CONFIG_LIBDIR_${INPUT_TARGET//-/_}"
if [ -n "${!tray_dir:-}" ]; then
    export CUP_TRAY_LIBDIR="${!tray_dir}"
    chmod +x .github/actions/build-for-linux/tray/pkg-config
    export PATH="$PWD/.github/actions/build-for-linux/tray:$PATH"
fi
pnpm install --frozen-lockfile
pnpm test
if [ "${BUILD_VERIFY_ONLY:-false}" = true ] && [ "$INPUT_TARGET" = "x86_64-unknown-linux-gnu" ]; then
    TAURI_PLATFORM=linux pnpm check:assets
fi
sed -i "s/#openssl/openssl={version=\"0.10\",features=[\"vendored\"]}/g" src-tauri/Cargo.toml
if [ "${BUILD_VERIFY_ONLY:-false}" = true ]; then
    # Keep the updater compiled, but only bundle installers (no updater artifact or signing key).
    pnpm tauri build --target "$INPUT_TARGET" -b deb,rpm
elif [ "$INPUT_TARGET" = "x86_64-unknown-linux-gnu" ]; then
    export APPIMAGE_BUNDLE_GSTREAMER=1
    pnpm tauri build --target $INPUT_TARGET
else
    pnpm tauri build --target $INPUT_TARGET -b deb rpm
fi
node scripts/fix-deb-dependencies.mjs "src-tauri/target/$INPUT_TARGET/release/bundle/deb"

# Native hosts can execute the tests; never try to run a cross-built executable.
if [ "$(rustc -vV | sed -n 's/^host: //p')" = "$INPUT_TARGET" ]; then
    cargo test --manifest-path src-tauri/Cargo.toml --release --features custom-protocol --target "$INPUT_TARGET"
fi
