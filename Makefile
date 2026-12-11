DEVICE ?= tv
APP_ID = io.strem.webos
SERVER_VERSION = 4.20.19
FFMPEG_VERSION = $(shell python3 -c "import json; print(json.load(open('ci/dependencies.json'))['ffmpeg']['version'])")
VERSION = $(shell python3 -c "import json; print(json.load(open('app/appinfo.json'))['version'])")
IPK = $(APP_ID)_$(VERSION)_all.ipk
WEBOS_SDK ?= $(HOME)/webos-ndk

.PHONY: build package deploy launch restart clean setup-env ffmpeg patch-server check-subtitles check-mdblist check-audio-preferences check-settings-ui

service/server.js:
	@echo "==> Downloading Stremio server v$(SERVER_VERSION)..."
	@curl -fsSL --retry 3 -o $@.tmp "https://dl.strem.io/server/v$(SERVER_VERSION)/webos/server.js"
	@mv $@.tmp $@

setup-env:
	@WEBOS_SDK="$(WEBOS_SDK)" python3 ci/build-ffmpeg.py setup

service/bin/ffmpeg: Makefile ci/dependencies.json ci/build-ffmpeg.py
	@echo "==> Building pinned FFmpeg v$(FFMPEG_VERSION) for webOS ARMv7..."
	@WEBOS_SDK="$(WEBOS_SDK)" python3 ci/build-ffmpeg.py build

service/bin/ffprobe: service/bin/ffmpeg
	@test -x $@ || WEBOS_SDK="$(WEBOS_SDK)" python3 ci/build-ffmpeg.py build

ffmpeg: service/bin/ffmpeg service/bin/ffprobe

patch-server: service/server.js scripts/patch-server.js
	@node scripts/patch-server.js service/server.js

check-subtitles:
	@node scripts/check-subtitles.js

check-mdblist:
	@node scripts/check-mdblist.js

check-audio-preferences:
	@node scripts/check-audio-preferences.js

check-settings-ui:
	@node scripts/check-settings-ui.js

build: service/server.js service/bin/ffmpeg service/bin/ffprobe patch-server check-subtitles check-mdblist check-audio-preferences check-settings-ui
	@echo "==> Building webOS frontend..."
	@test -d frontend-webos || (echo "ERROR: frontend-webos/ ontbreekt" && exit 1)
	@rm -rf service/www
	@cp -a frontend-webos service/www
	@echo "==> Build complete"

package: build
	@rm -f $(IPK)
	@ares-package --no-minify app service -o .

deploy: package
	@for i in 1 2 3 4 5; do \
		ares-install --device $(DEVICE) $(IPK) && break || sleep 3; \
	done
	@ares-launch --device $(DEVICE) $(APP_ID)

launch:
	@ares-launch --device $(DEVICE) $(APP_ID)

restart:
	@-ares-launch --device $(DEVICE) --close $(APP_ID)
	@sleep 1
	@ares-launch --device $(DEVICE) $(APP_ID)

clean:
	rm -rf service/www service/server.js service/server.js.tmp service/bin build/ffmpeg-armv7 *.ipk
