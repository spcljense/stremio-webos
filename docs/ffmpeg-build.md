# FFmpeg build for LG webOS

The package build does not use John Van Sickle's prebuilt FFmpeg. The repository pins FFmpeg 7.1.6 source and the webOS NDK release in ci/dependencies.json. A fresh Linux x86_64 clone can run make package; the build downloads and checksum-verifies the pinned source and NDK automatically.

make setup-env installs the pinned NDK in the standard user-level location $HOME/webos-ndk. WEBOS_SDK can override that location. The repository does not refer to another checkout or a Codex workspace. Host builds require clang, lld, llvm-ar, llvm-nm, llvm-ranlib, llvm-strip, llvm-readelf, make, tar, xz, strings, and Python 3. On Ubuntu, install clang lld llvm build-essential python3 xz-utils.

FFmpeg is cross-compiled for the LG webOS ARMv7 ABI with Cortex-A9 and NEON. Both ffmpeg and ffprobe are fully static. The build disables audio/video decoders and encoders and all hardware devices. The ffmpeg command-line program requires libavfilter, so the build keeps that library and its small CLI-selected filter set while disabling other filters with --disable-everything. It retains the HTTP/HLS, MPEG-TS, MP4, Matroska, parser, and bitstream-filter pieces needed to inspect and remux streams. No software video encoding or decoding is bundled.

The repository-owned Stremio server patch selects stream copy for HLS/DLNA video and audio, removes software scaling, and caps FFmpeg worker threads at two. This keeps TV-side FFmpeg on the remux path. Streams that require transcoding will not be converted by this build and may be unsupported by the player.

Intermediate FFmpeg source and object files live under the ignored build/ directory and are removed after a successful compile. The pinned source archive is cached under $HOME/.cache/stremio-webos/sources; the installed SDK stays in $HOME/webos-ndk for later builds. make clean removes the checkout's generated binaries and build outputs but leaves these reusable downloads in place.
