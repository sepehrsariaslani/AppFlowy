# Rust desktop migration

## Goal

Replace the Flutter client with a Rust client in phases. Start with macOS desktop, then add Windows and Linux desktop. Android and web are later targets and must be considered when choosing the UI framework and core boundaries. Keep the existing Flutter client available until each Rust target reaches feature and data parity.

The aim is a faster, smaller desktop experience, but Rust alone does not guarantee either. Record comparable measurements before and during the migration and keep the Rust client only where it improves the target metrics without losing required behavior.

## Current architecture

- `frontend/appflowy_flutter/lib` contains about 1,679 Dart files; the Flutter packages contain about 538 more.
- `frontend/rust-lib` contains about 840 Rust source files and already implements most document, database, collaboration, search, storage, user, and AI services.
- Flutter currently calls Rust through `dart-ffi`, a C ABI, protobuf requests, and asynchronous notifications. A Rust desktop client can call the existing Rust APIs directly and remove that Dart/FFI hop from the desktop path.
- The local `local/customizations` branch includes Persian RTL layout changes, calendar and row UI changes, and Peyda fonts. Carry these into the Rust client.

## Migration sequence

1. Establish a release-build baseline on the same Mac: cold launch to usable workspace, warm launch, idle and typing frame time, memory use, and application bundle size.
2. Add a native Rust desktop target alongside Flutter. Keep the Rust core as the source of truth and call its managers directly; do not duplicate storage or collaboration logic in the UI.
3. Port startup, account selection, local mode, cloud sign-in, workspace navigation, and the Persian RTL appearance. Verify that the client opens the existing AppFlowy data directory and honors the current cloud configuration before enabling writes.
4. Port document editing, then database views including grid, board, and the customized calendar. Preserve keyboard behavior, search, drag and drop, imports, and AI interactions as each area moves.
5. Port settings, notifications, shortcuts, updates, and desktop packaging. Remove the Flutter desktop build only after the required desktop flows have parity and the data path has been exercised against a copy of real user data.
6. Compare release measurements with the baseline. Keep explicit performance targets for startup, typing, scrolling, memory, and binary size; investigate regressions before replacing the current desktop build.
7. Validate a shared UI framework on a small vertical slice for desktop, Android, and web before committing to it for the entire product. `eframe`/`egui` is one candidate: its official framework supports native and WebAssembly builds and has Android support, but its own documentation lists web text editing and mobile keyboard limitations. See the [eframe guide](https://github.com/emilk/egui/blob/main/crates/eframe/README.md) and [Android support release notes](https://github.com/emilk/egui/releases).
8. Add Android packaging and touch-first layouts after the desktop flow is stable. Rust supports Android compilation targets, but producing a usable APK also needs the Android build and platform integration. See the [Rust Android target guide](https://doc.rust-lang.org/rustc/platform-support/android.html).
9. Add a WebAssembly build with browser-specific storage, networking, file access, and threading adapters. The browser `wasm32-unknown-unknown` target does not provide normal filesystem or thread behavior, so the desktop core cannot simply be compiled unchanged for the web. See the [Rust WebAssembly target guide](https://doc.rust-lang.org/rustc/platform-support/wasm32-unknown-unknown.html).

## Data and compatibility rules

- Do not change the existing database schema as part of the UI rewrite.
- Do not point the Rust prototype at the live user database while the Flutter app may be open. Use a copy for development until single-client ownership and shutdown behavior are in place.
- Reuse the current user data directory, cloud configuration, and device identity only after their exact startup behavior has been ported.
- Retain the Flutter client as a fallback until read, write, sync, import, and export behavior is confirmed in the Rust client.

## Completion criteria

- The desktop application UI and application logic are authored in Rust, with no Flutter/Dart runtime or web frontend in the desktop product.
- Existing AppFlowy data, local and cloud sign-in, synchronization, editing, database views, and the local Persian RTL customizations work in the Rust client.
- The release build installs on the supported desktop platforms and has no unresolved data migration or packaging issues.
- Release measurements show the intended speed or resource improvement against the recorded baseline.
- Android and web builds pass their platform-specific input, storage, sync, accessibility, and packaging requirements before being called supported targets.

Platform windowing, text shaping, SQLite, and media libraries can still link native system libraries; “Rust client” here means the application and UI code are Rust rather than Dart/Flutter or a webview frontend.
