import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInsert, buildMarkdown, cardIsAdjacent, extForMime, hasTagData, isSupportedFile, DEFAULT_FORMATS } from "../src/format.ts";

const tags = {
  common: { title: "Song", artist: "Artist", album: "Album", date: "2020-01-02", genre: ["Rock", "Pop"] },
  format: { duration: 65.4 },
};

test("card format: fields, duration rounded, genres joined", () => {
  const out = buildInsert(tags, "file", { cardFormat: true, extraTags: false, poster: "art.jpg" });
  const lines = out.split("\n");
  assert.equal(lines[0], "```card-music");
  assert.equal(lines.at(-1), "```");
  assert.ok(lines.includes("title: Song"));
  assert.ok(lines.includes("author: Artist"));
  assert.ok(lines.includes("album: Album"));
  assert.ok(lines.includes("release_date: 2020-01-02"));
  assert.ok(lines.includes("duration: 65"));
  assert.ok(lines.includes("genres: Rock, Pop"));
  assert.ok(lines.includes("poster: art.jpg"));
});

test("title falls back to filename, artist line omitted when absent", () => {
  const out = buildInsert({ common: {}, format: {} }, "my song", {
    cardFormat: true,
    extraTags: false,
    poster: null,
  });
  assert.ok(out.includes("title: my song"));
  assert.ok(!out.includes("author:"));
  assert.ok(!out.includes("poster:"));
});

test("extra tags only in card format", () => {
  const withExtra = buildInsert(tags, "f", { cardFormat: true, extraTags: true, poster: null });
  assert.ok(withExtra.includes("codec:") === false); // no codec in fixture
  const t = { ...tags, common: { ...tags.common, bpm: 120 }, format: { ...tags.format, bitrate: 320000 } };
  const out = buildInsert(t, "f", { cardFormat: true, extraTags: true, poster: null });
  assert.ok(out.includes("bpm: 120"));
  assert.ok(out.includes("bitrate: 320000"));
  const plain = buildInsert(t, "f", { cardFormat: false, extraTags: true, poster: null });
  assert.ok(!plain.includes("bpm:"));
});

test("plain format: art, Artist — Title, italic album", () => {
  const out = buildInsert(tags, "f", { cardFormat: false, extraTags: false, poster: "art.jpg" });
  assert.deepEqual(out.split("\n"), ["![[art.jpg]]", "Artist — Song", "*Album*"]);
});

test("plain format with no art and no artist", () => {
  const out = buildInsert({ common: {}, format: {} }, "track01", {
    cardFormat: false,
    extraTags: false,
    poster: null,
  });
  assert.equal(out, "track01");
});

test("newlines are flattened out of field values", () => {
  const out = buildInsert({ common: { title: "a\nb" }, format: {} }, "f", {
    cardFormat: true,
    extraTags: false,
    poster: null,
  });
  assert.ok(out.includes("title: a b"));
});

test("hasTagData ignores technical format fields", () => {
  const noTags = { common: {}, format: { duration: 65.4, bitrate: 320000, codec: "MPEG 1 Layer 3" } };
  assert.equal(hasTagData(noTags), false);
  assert.equal(hasTagData({ common: { title: "Song" }, format: {} }), true);
  assert.equal(hasTagData({ common: { artist: "Artist" }, format: {} }), true);
  assert.equal(hasTagData({ common: { comment: [{ text: "hi" }] }, format: {} }), true);
  assert.equal(hasTagData({ common: { comment: [{ text: "  " }] }, format: {} }), false);
});

test("default formats include audio but no video containers", () => {
  assert.ok(isSupportedFile("a/song.mp3", DEFAULT_FORMATS));
  assert.ok(isSupportedFile("a/song.flac", DEFAULT_FORMATS));
  assert.ok(isSupportedFile("a/SONG.MP3", DEFAULT_FORMATS));
  assert.ok(!isSupportedFile("a/clip.mp4", DEFAULT_FORMATS));
  assert.ok(!isSupportedFile("a/clip.mkv", DEFAULT_FORMATS));
  assert.ok(!isSupportedFile("a/clip.webm", DEFAULT_FORMATS));
  assert.ok(!isSupportedFile("noext", DEFAULT_FORMATS));
});

test("custom formats replace the default set", () => {
  assert.ok(isSupportedFile("a/clip.mp4", ["mp4"]));
  assert.ok(!isSupportedFile("a/song.mp3", ["mp4"]));
});

test("cardIsAdjacent matches the card on the configured side, skipping blank lines", () => {
  const card = "```card-music\ntitle: Song\n```";
  const after = ["![[song.mp3]]", "", "```card-music", "title: Song", "```"];
  assert.equal(cardIsAdjacent(after, 0, card, false), true);
  assert.equal(cardIsAdjacent(after, 0, card, true), false);

  const before = ["intro", "", "```card-music", "title: Song", "```", "", "![[song.mp3]]"];
  assert.equal(cardIsAdjacent(before, 6, card, true), true);
  assert.equal(cardIsAdjacent(before, 6, card, false), false);

  assert.equal(cardIsAdjacent(["![[song.mp3]]"], 0, card, true), false);
  assert.equal(cardIsAdjacent(["![[song.mp3]]"], 0, card, false), false);
});

test("extForMime", () => {
  assert.equal(extForMime("image/png"), "png");
  assert.equal(extForMime("image/jpeg"), "jpg");
  assert.equal(extForMime("image/webp"), "webp");
  assert.equal(extForMime("application/octet-stream"), "jpg");
});

test("buildMarkdown fragment: no frontmatter, links the audio", () => {
  const out = buildMarkdown(tags, "song.mp3", "art.jpg", false);
  assert.ok(!out.startsWith("---"));
  assert.ok(out.includes("Audio metadata for [[song.mp3]]."));
  assert.ok(out.includes("**title:** Song"));
  assert.ok(out.includes("**artist:** Artist"));
  assert.ok(out.endsWith("![[art.jpg]]"));
});

test("buildMarkdown sidecar: frontmatter with audio link and searchable fields", () => {
  const out = buildMarkdown(tags, "song.mp3", null, true);
  const lines = out.split("\n");
  assert.equal(lines[0], "---");
  assert.ok(lines.includes("audio-tags-sidecar: true"));
  assert.ok(lines.includes('audio: "[[song.mp3]]"'));
  assert.ok(lines.includes('title: "Song"'));
  assert.ok(lines.includes('artist: "Artist"'));
  assert.ok(lines.includes('duration: "65"'));
  assert.equal(lines.filter((l) => l === "---").length, 2);
});

test("sidecar body embeds the audio player; fragment does not", () => {
  const side = buildMarkdown(tags, "song.mp3", null, true);
  assert.ok(side.includes("![[song.mp3]]"));
  const frag = buildMarkdown(tags, "song.mp3", null, false);
  assert.ok(!frag.includes("![[song.mp3]]"));
});

test("buildMarkdown title falls back to the name without extension", () => {
  const out = buildMarkdown({ common: {}, format: {} }, "My Track.flac", null, true);
  assert.ok(out.includes('title: "My Track"'));
});

test("buildMarkdown escapes quotes in frontmatter", () => {
  const out = buildMarkdown({ common: { title: 'He said "hi"' }, format: {} }, "a.mp3", null, true);
  assert.ok(out.includes('title: "He said \\"hi\\""'));
});
