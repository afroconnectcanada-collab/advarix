// Run with: npm test   (Node's built-in test runner, no extra packages)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../timeline.js';
import { timelineToShotstack, outputSize } from '../../../base44/shared/exportTimeline.js';

const mainId = (tl) => tl.tracks.find((t) => t.role === 'main').id;
const video = (props) => T.createClip('video', { src: 'v.mp4', source_duration_ms: 20000, duration_ms: 5000, ...props });

test('create timeline has default tracks', () => {
  const tl = T.createTimeline({ width: 1080, height: 1920 });
  assert.equal(tl.canvas.height, 1920);
  assert.ok(tl.tracks.some((t) => t.role === 'main'));
  assert.equal(T.getDuration(tl), 0);
});

test('addClip avoids overlaps', () => {
  let tl = T.createTimeline();
  tl = T.addClip(tl, mainId(tl), video({ start_ms: 0 }));
  tl = T.addClip(tl, mainId(tl), video({ start_ms: 2000 }));
  const clips = T.findTrack(tl, mainId(tl)).clips;
  assert.equal(clips[1].start_ms, 5000);
  assert.deepEqual(T.validate(tl), []);
});

test('magnetic insert pushes later clips', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0 });
  const b = video({ start_ms: 5000 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.addClip(tl, mainId(tl), b);
  tl = T.addClip(tl, mainId(tl), video({ start_ms: 5000, duration_ms: 2000 }), { magnetic: true });
  const clips = T.findTrack(tl, mainId(tl)).clips;
  assert.deepEqual(clips.map((c) => c.start_ms), [0, 5000, 7000]);
});

test('split keeps source continuity', () => {
  let tl = T.createTimeline();
  const c = video({ start_ms: 1000, in_ms: 2000 });
  tl = T.addClip(tl, mainId(tl), c);
  const { timeline, newClipId } = T.splitClip(tl, c.id, 3000);
  const left = T.findClip(timeline, c.id).clip;
  const right = T.findClip(timeline, newClipId).clip;
  assert.equal(left.duration_ms, 2000);
  assert.equal(right.start_ms, 3000);
  assert.equal(right.in_ms, 4000);
  assert.equal(right.duration_ms, 3000);
});

test('split with keyframes keeps the value at the cut', () => {
  let tl = T.createTimeline();
  const c = video({ start_ms: 0 });
  tl = T.addClip(tl, mainId(tl), c);
  tl = T.setKeyframe(tl, c.id, 'opacity', 0, 0, 'linear');
  tl = T.setKeyframe(tl, c.id, 'opacity', 4000, 1, 'linear');
  const { timeline, newClipId } = T.splitClip(tl, c.id, 2000);
  const right = T.findClip(timeline, newClipId).clip;
  assert.equal(T.valueAt(right, 'opacity', 0), 0.5);
  assert.equal(T.valueAt(right, 'opacity', 2000), 1);
});

test('trim respects source bounds and neighbours', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0, in_ms: 1000 });
  const b = video({ start_ms: 6000 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.addClip(tl, mainId(tl), b);
  // extend end past neighbour -> stops at 6000
  tl = T.trimClip(tl, a.id, 'end', 9000);
  assert.equal(T.findClip(tl, a.id).clip.duration_ms, 6000);
  // trim start forward 500ms -> in_ms moves too
  tl = T.trimClip(tl, a.id, 'start', 500);
  const ca = T.findClip(tl, a.id).clip;
  assert.equal(ca.start_ms, 500);
  assert.equal(ca.in_ms, 1500);
  // can't trim start earlier than source start (in_ms=1500 -> earliest 500-1500 => 0 clamp)
  tl = T.trimClip(tl, b.id, 'start', 0);
  const cb = T.findClip(tl, b.id).clip;
  assert.equal(cb.start_ms, 6000); // b.in_ms is 0 and a ends at 6000
});

test('ripple delete closes the gap', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0 });
  const b = video({ start_ms: 5000 });
  const c = video({ start_ms: 10000 });
  for (const x of [a, b, c]) tl = T.addClip(tl, mainId(tl), x);
  tl = T.deleteClips(tl, [b.id], { ripple: true });
  assert.equal(T.findClip(tl, c.id).clip.start_ms, 5000);
});

test('locked track cannot be edited', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.updateTrack(tl, mainId(tl), { locked: true });
  const before = tl;
  tl = T.moveClip(tl, a.id, { start_ms: 3000 });
  tl = T.deleteClips(tl, [a.id]);
  assert.equal(T.findClip(tl, a.id).clip.start_ms, 0);
  assert.equal(T.findClip(before, a.id).clip.start_ms, 0);
});

test('speed change shortens clip and keeps source range', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0, duration_ms: 4000 });
  const b = video({ start_ms: 4000 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.addClip(tl, mainId(tl), b);
  tl = T.setSpeed(tl, a.id, 2);
  assert.equal(T.findClip(tl, a.id).clip.duration_ms, 2000);
  tl = T.setSpeed(tl, a.id, 0.5);
  assert.equal(T.findClip(tl, a.id).clip.duration_ms, 8000);
  assert.equal(T.findClip(tl, b.id).clip.start_ms, 10000); // pushed right, no overlap
  assert.deepEqual(T.validate(tl), []);
});

test('reverse source time', () => {
  const c = video({ in_ms: 1000, duration_ms: 4000, reverse: true });
  assert.equal(T.sourceTime(c, 0), 5000);
  assert.equal(T.sourceTime(c, 4000), 1000);
});

test('group move and copy/paste', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0 });
  const txt = T.createClip('text', { start_ms: 0, duration_ms: 2000 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.addClip(tl, tl.tracks.find((t) => t.type === 'text').id, txt);
  tl = T.groupClips(tl, [a.id, txt.id]);
  tl = T.moveClip(tl, a.id, { start_ms: 1000 });
  assert.equal(T.findClip(tl, txt.id).clip.start_ms, 1000);
  const items = T.copyClips(tl, [a.id, txt.id]);
  const res = T.pasteClips(tl, items, 10000);
  assert.equal(res.ids.length, 2);
  assert.deepEqual(T.validate(res.timeline), []);
});

test('snapping', () => {
  assert.equal(T.snapTime(1040, [0, 1000, 5000], 60), 1000);
  assert.equal(T.snapTime(1200, [0, 1000, 5000], 60), 1200);
});

test('volume with fades', () => {
  const c = T.createClip('audio', { duration_ms: 10000, fade_in_ms: 1000, fade_out_ms: 2000 });
  assert.equal(T.volumeAt(c, 500), 0.5);
  assert.equal(T.volumeAt(c, 5000), 1);
  assert.equal(T.volumeAt(c, 9000), 0.5);
});

test('captions from words + SRT', () => {
  const words = [
    { w: 'Hello', s: 0, e: 400 }, { w: 'world.', s: 450, e: 900 },
    { w: 'This', s: 1500, e: 1700 }, { w: 'is', s: 1700, e: 1800 }, { w: 'Advarix', s: 1800, e: 2400 },
  ];
  const clips = T.buildCaptionClips(words);
  assert.equal(clips.length, 2);
  assert.equal(clips[0].text, 'Hello world.');
  const { timeline, trackId } = T.setCaptions(T.createTimeline(), clips);
  const srt = T.toSRT(T.findTrack(timeline, trackId));
  assert.match(srt, /00:00:00,000 --> 00:00:00,900\nHello world\./);
});

test('silence removal shortens clip and shifts later clips', () => {
  let tl = T.createTimeline();
  const a = video({ start_ms: 0, duration_ms: 10000 });
  const b = video({ start_ms: 10000 });
  tl = T.addClip(tl, mainId(tl), a);
  tl = T.addClip(tl, mainId(tl), b);
  tl = T.removeSilences(tl, a.id, [{ s: 2000, e: 4000 }], { padding_ms: 0 });
  const track = T.findTrack(tl, mainId(tl));
  assert.equal(track.clips.length, 3);
  assert.equal(T.findClip(tl, b.id).clip.start_ms, 8000);
  assert.deepEqual(T.validate(tl), []);
});

test('serialize / deserialize round trip', () => {
  let tl = T.createTimeline();
  tl = T.addClip(tl, mainId(tl), video({}));
  const back = T.deserialize(T.serialize(tl));
  assert.deepEqual(T.validate(back), []);
  assert.equal(back.tracks.length, tl.tracks.length);
});

test('export: output size keeps aspect ratio', () => {
  assert.deepEqual(outputSize({ width: 1080, height: 1920 }, '1080'), { width: 1080, height: 1920 });
  assert.deepEqual(outputSize({ width: 1920, height: 1080 }, 'hd'), { width: 1280, height: 720 });
});

test('export: shotstack edit with ducking and watermark', () => {
  let tl = T.createTimeline({ width: 1080, height: 1920 });
  tl = T.addClip(tl, mainId(tl), video({ start_ms: 2000, duration_ms: 3000, export_src: 'https://x/v.mp4' }));
  const music = tl.tracks.find((t) => t.role === 'music');
  tl = T.addClip(tl, music.id, T.createClip('audio', { src: 'https://x/m.mp3', duration_ms: 8000, source_duration_ms: 60000 }));
  const { edit, warnings } = timelineToShotstack(tl, { resolution: '1080', watermark: true });
  assert.equal(edit.output.size.height, 1920);
  const audioClips = edit.timeline.tracks.flatMap((t) => t.clips).filter((c) => c.asset.type === 'audio');
  assert.equal(audioClips.length, 3); // before / under / after the video
  assert.equal(audioClips[1].asset.volume, 0.25);
  assert.equal(edit.timeline.tracks[0].clips[0].asset.text, 'Made with Advarix Studio');
  assert.ok(Array.isArray(warnings));
});
