# Feed native media player

## Scope

The Feed preview offers an explicit play action for direct audio/video files
in row documents (file, video and audio blocks) and Media properties.
The same action works in the expanded read-only reader. No native decoder
or video download is started by scrolling or displaying a card.

The implementation uses the documented media_kit 1.2.6,
media_kit_video 2.0.1 and media_kit_libs_video 1.0.7 packages.
The target native platforms are Android, iOS, macOS, Windows and Linux.
For Linux, the upstream instructions require system libmpv (e.g. on Debian or
Ubuntu, libmpv-dev and mpv); distribution packaging must include the correct
runtime dependency. See https://pub.dev/packages/media_kit for native
requirements and licensing. Review native mpv/FFmpeg redistribution licenses
and binary provenance before distributing the app. No native build or
dependency resolution was performed for this change.

## Reproducible dependency setup

The Flutter project currently declares Flutter >=3.27.4. The three direct
package versions are pinned; the existing pubspec.lock, CocoaPods lockfile
and generated platform registrants were deliberately not hand-edited.
Run the normal project's dependency/bootstrap workflow (including flutter
pub get in frontend/appflowy_flutter) to resolve the actual transitive
versions and regenerate plugin registration before compiling. The old
lockfile must not be used with an enforce-lockfile CI job until regenerated
and reviewed. Validate native build, Android ABI support and platform
minimums, Apple signing/packaging, and Linux libmpv packaging on each target.
No claim of a successful executable build is made.

## Data flow and constraints

- An explicit click opens one native dialog at a time; playback is not
  automatically started, including after app background/foreground changes.
- Recheck identity, workspace, database row access and exact original
  block/attachment or Media cell entry before and after preparation,
  before resuming playback and every 10 seconds while open.
- Local sources are restricted to the existing managed application storage
  resolver. Authenticated Cloud sources use the configured origin and
  workspace blob path, HTTPS (loopback HTTP for development), no redirects;
  external direct files receive no token.
- Download/copy incrementally to a unique app temporary directory;
  maximum 256 MiB, five minutes of transfer and 25-second read inactivity.
  No entire-file byte buffer. Validate the response type and the binary
  container header, force the recognized demuxer and restrict the native
  decoder to file protocol; disable autoload of adjacent media/subtitles
  and YouTube URL extraction.
- Controls: play/pause, elapsed time/duration, seek, ±10 seconds, volume,
  mute, 0.5x–2x speed, expanded player window, localized errors.
  Release the native player and delete the staged file on close/error.
  A hard process crash may leave a file in OS-managed temporary storage.
- Container support is limited to direct MP4/MOV, Matroska/WebM, Ogg,
  FLAC, WAV, AVI, MP3 and AAC signatures; individual codecs depend on the
  actual native libraries. Unrecognized or oversized sources fail closed.
- The whole file is prepared before playback, not progressive streaming.
  HLS/DASH, DRM, arbitrary embeds, external subtitles, background audio,
  picture-in-picture and web player are outside this phase. External
  video pages remain ordinary links in the expanded reader.
- Native decoder hardening reduces the attack surface; it is not a
  security sandbox or an assurance of safe decoding of arbitrary files.
  Runtime permission, performance and native library review are still
  necessary prior to production release.
