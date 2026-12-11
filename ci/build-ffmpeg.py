#!/usr/bin/env python3
"""Build a pinned, static ARMv7 remux-only FFmpeg for LG webOS."""
from pathlib import Path
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DEPS = json.loads((ROOT / "ci/dependencies.json").read_text())
TRIPLE = "arm-webos-linux-gnueabi"
TARGET = "armv7a-webos-linux-gnueabi"
SDK = Path(os.environ.get("WEBOS_SDK", str(Path.home() / "webos-ndk"))).expanduser().resolve()
CACHE = Path.home() / ".cache" / "stremio-webos"
WORK = ROOT / "build" / "ffmpeg-armv7"
HOST_TOOLS = ("clang", "clang++", "cc", "ld.lld", "llvm-ar", "llvm-nm", "llvm-ranlib",
              "llvm-strip", "llvm-readelf", "strings", "make", "tar", "xz")

def digest(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def need_host_tools():
    missing = [name for name in HOST_TOOLS if shutil.which(name) is None]
    if missing:
        raise SystemExit("Missing host build tools: " + ", ".join(missing) +
                         ". On Ubuntu install clang lld llvm build-essential python3 xz-utils.")
    if platform.system() != "Linux" or platform.machine().lower() not in ("x86_64", "amd64"):
        raise SystemExit("This pinned build currently supports Linux x86_64 hosts.")

def download_verified(url, target, expected):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file() and digest(target) == expected:
        print("Verified cached download:", target)
        return target
    part = target.with_name(target.name + ".part")
    part.unlink(missing_ok=True)
    h = hashlib.sha256()
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "stremio-webos-build/1"})
        with urllib.request.urlopen(request, timeout=90) as response, part.open("wb") as out:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                h.update(chunk)
        actual = h.hexdigest()
        if actual != expected:
            raise SystemExit(f"SHA256 mismatch for {target.name}: expected {expected}, got {actual}")
        part.replace(target)
    except Exception:
        part.unlink(missing_ok=True)
        raise
    print("Downloaded and verified:", target.name)
    return target

def sdk_layout(sdk):
    sdk = Path(sdk)
    sysroot = sdk / TRIPLE / "sysroot"
    gcc_root = sdk / "lib" / "gcc" / TRIPLE
    installs = sorted(p.parent for p in gcc_root.glob("*/crtbegin.o")
                      if (p.parent / "libgcc.a").is_file())
    required = (sysroot / "usr/lib/crt1.o", sysroot / "usr/lib/crti.o",
                sysroot / "lib/ld-linux.so.3", sysroot / "usr/include/stdlib.h",
                sysroot / "usr/lib/libc.a", sysroot / "usr/lib/libm.a")
    if len(installs) != 1 or not all(p.is_file() for p in required):
        return None
    cxx_config = sdk / TRIPLE / "include" / "c++" / installs[0].name / TRIPLE / "bits" / "c++config.h"
    if not cxx_config.is_file():
        return None
    return sysroot, installs[0]

def ensure_sdk():
    layout = sdk_layout(SDK)
    if layout:
        return layout
    if SDK.exists():
        raise SystemExit(f"WEBOS_SDK exists but is incomplete: {SDK}. Remove or replace that SDK directory, then retry.")
    if platform.system() != "Linux":
        raise SystemExit("No pinned webOS NDK asset is configured for this host.")
    asset = DEPS["webos_ndk"]["assets"]["linux-aarch64"]
    archive = download_verified(asset["url"], CACHE / "downloads" / asset["archive"], asset["sha256"])
    SDK.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=".webos-ndk-install-", dir=str(SDK.parent)))
    try:
        subprocess.run(["tar", "-xjf", str(archive), "--strip-components=1", "-C", str(stage)], check=True)
        if not sdk_layout(stage):
            raise SystemExit("Downloaded NDK did not contain the expected ARM webOS sysroot and GCC runtime.")
        stage.replace(SDK)
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    archive.unlink(missing_ok=True)
    print("Installed pinned webOS NDK:", SDK)
    return sdk_layout(SDK)

def run_logged(args, cwd, log):
    log = Path(log)
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open("w") as output:
        result = subprocess.run(args, cwd=cwd, stdout=output, stderr=subprocess.STDOUT)
    if result.returncode:
        print("Command failed; last build lines from", log, file=sys.stderr)
        try:
            print("\n".join(log.read_text(errors="replace").splitlines()[-35:]), file=sys.stderr)
        except OSError:
            pass
        raise SystemExit(result.returncode)

def write_cc_wrapper(path, sysroot, gcc_install, cxx=False):
    compiler = shutil.which("clang++" if cxx else "clang")
    text = """#!/usr/bin/env python3
import subprocess, sys
from pathlib import Path
compiler = {compiler!r}
sysroot = Path({sysroot!r})
gcc_install = Path({gcc_install!r})
args = [
    compiler, "-mcpu=cortex-a9", "-mfpu=neon-vfpv3", "-mfloat-abi=softfp",
    *sys.argv[1:], "--target={target}", "--sysroot=" + str(sysroot),
    "--gcc-install-dir=" + str(gcc_install), "--start-no-unused-arguments",
    "--rtlib=libgcc", "-fuse-ld=lld",
    "-Wl,-rpath-link," + str(sysroot / "usr/lib"), "--end-no-unused-arguments"
]
raise SystemExit(subprocess.call(args))
""".format(compiler=compiler, sysroot=str(sysroot), gcc_install=str(gcc_install), target=TARGET)
    path.write_text(text)
    path.chmod(0o755)

def verify_binary(path):
    path = Path(path)
    header = subprocess.check_output(["llvm-readelf", "-h", str(path)], text=True)
    if "ELF32" not in header or "ARM" not in header:
        raise SystemExit(f"{path.name} is not a 32-bit ARM executable.")
    program = subprocess.check_output(["llvm-readelf", "-l", str(path)], text=True)
    dynamic = subprocess.check_output(["llvm-readelf", "-d", str(path)], text=True,
                                      stderr=subprocess.STDOUT)
    if "INTERP" in program or "(NEEDED)" in dynamic:
        raise SystemExit(f"{path.name} is not fully static.")
    strings = subprocess.check_output(["strings", "-a", str(path)], text=True, errors="replace")
    for marker in ("--enable-neon", "--disable-encoders", "--disable-decoders"):
        if marker not in strings:
            raise SystemExit(f"{path.name} does not prove required build option {marker}.")
    return header

def verify_build_profile(source):
    source = Path(source)
    config = (source / "config.h").read_text(errors="replace")
    components = (source / "config_components.h").read_text(errors="replace")
    required_disabled = ("#define CONFIG_DECODERS 0", "#define CONFIG_ENCODERS 0",
                         "#define CONFIG_LIBX264 0", "#define CONFIG_LIBX265 0")
    for marker in required_disabled:
        if marker not in config:
            raise SystemExit("FFmpeg profile does not prove disabled software codecs: " + marker)
    enabled_codecs = [line for line in components.splitlines()
                      if line.startswith("#define CONFIG_") and
                      (line.endswith("_ENCODER 1") or line.endswith("_DECODER 1"))]
    if enabled_codecs:
        raise SystemExit("FFmpeg profile unexpectedly enables codec(s): " + ", ".join(enabled_codecs[:8]))

def build():
    need_host_tools()
    sysroot, gcc_install = ensure_sdk()
    ff = DEPS["ffmpeg"]
    archive = download_verified(ff["url"], CACHE / "sources" / ff["archive"], ff["sha256"])
    if WORK.exists():
        shutil.rmtree(WORK)
    source_parent = WORK / "source"
    source_parent.mkdir(parents=True)
    subprocess.run(["tar", "-xJf", str(archive), "-C", str(source_parent)], check=True)
    source = source_parent / ("ffmpeg-" + ff["version"])
    if not (source / "configure").is_file():
        raise SystemExit("FFmpeg source archive did not contain the expected configure script.")
    wrapper = source / "arm-cc.py"
    write_cc_wrapper(wrapper, sysroot, gcc_install)
    write_cc_wrapper(source / "arm-cxx.py", sysroot, gcc_install, cxx=True)
    flags = [
        "--prefix=/usr", "--enable-cross-compile", "--host-cc=cc",
        "--cc=./arm-cc.py", "--cxx=./arm-cxx.py", "--arch=arm", "--cpu=cortex-a9",
        "--target-os=linux", "--sysroot=" + str(sysroot), "--enable-neon",
        "--ar=llvm-ar", "--nm=llvm-nm", "--ranlib=llvm-ranlib",
        "--strip=llvm-strip", "--pkg-config=" + (shutil.which("false") or "/usr/bin/false"),
        "--enable-static", "--disable-shared", "--extra-ldflags=-static",
        "--extra-cflags=-Dstatic_assert=_Static_assert",
        "--disable-everything", "--disable-autodetect",
        "--disable-debug", "--disable-doc", "--disable-avdevice",
        # ffmpeg requires libavfilter; --disable-everything leaves only the CLI-selected filters enabled.
        "--disable-swscale", "--disable-postproc",
        "--disable-hwaccels", "--disable-decoders", "--disable-encoders",
        "--enable-ffmpeg", "--enable-ffprobe",
        "--enable-demuxer=matroska,mov,mpegts,hls,flv,avi,asf,mpegps,rm,mp3,aac,wav,rtsp",
        "--enable-muxer=matroska,mp4,mpegts,hls,segment",
        "--enable-protocol=file,pipe,http,https,tcp,tls,crypto,udp,rtp,data",
        "--enable-parser=h264,hevc,aac,ac3,eac3,dca,mpegaudio,opus,vorbis,flac,mlp",
        "--enable-bsf=h264_mp4toannexb,hevc_mp4toannexb,aac_adtstoasc,extract_extradata"
    ]
    run_logged([str(source / "configure"), *flags], source, WORK / "configure.log")
    verify_build_profile(source)
    jobs = max(1, min(int(os.environ.get("FFMPEG_JOBS", "4")), os.cpu_count() or 2))
    run_logged(["make", "-j" + str(jobs)], source, WORK / "build.log")
    stage = WORK / "stage"
    run_logged(["make", "install", "DESTDIR=" + str(stage)], source, WORK / "install.log")
    bindir = stage / "usr" / "bin"
    binaries = [bindir / "ffmpeg", bindir / "ffprobe"]
    if not all(p.is_file() for p in binaries):
        raise SystemExit("FFmpeg install did not produce both ffmpeg and ffprobe.")
    for binary in binaries:
        subprocess.run(["llvm-strip", "--strip-all", str(binary)], check=True)
        verify_binary(binary)
    out = ROOT / "service" / "bin"
    out.mkdir(parents=True, exist_ok=True)
    staged = []
    try:
        for binary in binaries:
            temp = out / ("." + binary.name + ".new")
            shutil.copyfile(binary, temp)
            temp.chmod(0o755)
            verify_binary(temp)
            staged.append((temp, out / binary.name))
        for temp, target in staged:
            temp.replace(target)
    except Exception:
        for temp, _ in staged:
            temp.unlink(missing_ok=True)
        raise
    print(f"Built FFmpeg {ff['version']} for {TARGET}: static ARMv7 Cortex-A9 + NEON.")
    print("Video/audio encoding and decoding are disabled; the bundled server patch remuxes with stream copy and caps threads at 2.")
    shutil.rmtree(WORK, ignore_errors=True)
    try:
        (ROOT / "build").rmdir()
    except OSError:
        pass

def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("setup", "build"):
        raise SystemExit("usage: ci/build-ffmpeg.py setup|build")
    need_host_tools()
    if sys.argv[1] == "setup":
        ensure_sdk()
        print("Pinned webOS ARMv7 build tools are ready.")
    else:
        build()

if __name__ == "__main__":
    main()
