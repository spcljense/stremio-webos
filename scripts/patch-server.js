#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const target = process.argv[2] || path.join(__dirname, '..', 'service', 'server.js');
let source = fs.readFileSync(target, 'utf8');
const applied = [];

function replaceExact(name, original, patched, expectedCount = 1,
    expectedPatchedBefore = 0, expectedPatchedAfter = expectedCount,
    expectedAlreadyPatched = expectedPatchedAfter) {
    const originalCount = source.split(original).length - 1;
    const patchedCount = source.split(patched).length - 1;
    if (originalCount === 0 && patchedCount === expectedAlreadyPatched) {
        return;
    }
    if (originalCount !== expectedCount || patchedCount !== expectedPatchedBefore) {
        throw new Error('Unexpected Stremio server bundle for ' + name +
            ': original=' + originalCount + ', patched=' + patchedCount +
            ', expected original=' + expectedCount + ', patched before=' +
            expectedPatchedBefore + '. Refusing to package.');
    }
    source = source.split(original).join(patched);
    const verifiedPatchedCount = source.split(patched).length - 1;
    if (verifiedPatchedCount !== expectedPatchedAfter) {
        throw new Error('Server patch verification failed for ' + name +
            ': patched=' + verifiedPatchedCount + ', expected=' +
            expectedPatchedAfter + '. Refusing to package.');
    }
    applied.push(name);
}

replaceExact(
    'remote-stream buffer cap',
    'M=(function(e){c(r,e);var n=b(r);function r(e){var i;u(this,r),i=n.call(this),',
    'M=(function(e){c(r,e);var n=b(r);function r(e){var i;u(this,r),i=n.call(this,{highWaterMark:1048576}),'
);

if (!source.includes('maxBytesLimit:26214400')) {
    throw new Error('Unexpected server bundle: maxBytesLimit guard is missing.');
}

replaceExact(
    'HLS video stream-copy fallback',
    'notTransmuxing:["-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-tune","zerolatency"]',
    'notTransmuxing:["-c:v","copy"]'
);
replaceExact(
    'HLS audio stream-copy branch',
    'transmuxing:["-c:a","copy","-strict","experimental","-ac","2"]',
    'transmuxing:["-c:a","copy"]'
);
replaceExact(
    'HLS audio stream-copy fallback',
    'notTransmuxing:["-c:a","aac","-strict","experimental","-ac","2"]',
    'notTransmuxing:["-c:a","copy"]'
);
replaceExact(
    'quality scaling removal',
    'q&&instance.videoStream.size[1]-q>100&&(transcodeArgs=transcodeArgs.concat(["-vf","scale=-2:"+req.params.quality])',
    'false&&(transcodeArgs=transcodeArgs.concat(["-vf","scale=-2:"+req.params.quality])'
);
replaceExact('FFmpeg thread cap', '"-threads","0"', '"-threads","2"', 3, 0, 3, 5);
replaceExact(
    'FFmpeg probe/transcode thread cap',
    '["-i",options.mediaURL,"-threads",accelConfig.encodeThreads+""],',
    '["-i",options.mediaURL,"-threads","2"],'
);
replaceExact(
    'DLNA video stream-copy path',
    '"-c:v",vidTransmux?"copy":"libx264"',
    '"-c:v","copy"',
    1, 4, 5, 5
);
replaceExact(
    'DLNA audio stream-copy path',
    '"-c:a",audTransmux?"copy":"aac"',
    '"-c:a","copy"',
    1, 4, 5, 5
);
replaceExact(
    'DLNA H.264/HEVC bitstream filters',
    'vidTransmux&&(args=args.concat(ffmpegArgs.video.getFilter(instance)))',
    'args=args.concat(ffmpegArgs.video.getFilter(instance))',
    1, 1, 1, 1
);
replaceExact(
    'DLNA thread cap and encoder-only tune removal',
    '"-loglevel",process.env.FFMPEG_DEBUG?"warning":"error","-tune","zerolatency","-f","mpegts"',
    '"-loglevel",process.env.FFMPEG_DEBUG?"warning":"error","-threads","2","-f","mpegts"'
);

const required = [
    'notTransmuxing:["-c:v","copy"]',
    'transmuxing:["-c:a","copy"]',
    'notTransmuxing:["-c:a","copy"]',
    '"-threads","2"',
    '"-c:v","copy"',
    '"-c:a","copy"'
];
for (const token of required) {
    if (!source.includes(token)) {
        throw new Error('FFmpeg server patch verification failed: missing ' + token);
    }
}
if (source.includes('"-threads","0"') ||
    source.includes('accelConfig.encodeThreads+""') ||
    source.includes('notTransmuxing:["-c:v","libx264"') ||
    source.includes('notTransmuxing:["-c:a","aac"')) {
    throw new Error('FFmpeg server patch verification failed: an unrestricted encode path remains.');
}

fs.writeFileSync(target, source, 'utf8');
console.log(applied.length
    ? 'Applied server patches: ' + applied.join(', ') + '.'
    : 'Server buffer/remux/thread patches already applied.');
