# 複数アーティストのアルバムを1枚にまとめる Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mac のアルバム画面で、サウンドトラックなどを1枚のアルバムとして、トラック順・共通のカバーで表示する。

**Architecture:** 純粋関数 `groupAlbums`（新規 `src/albumGroup.ts`）が曲を実際のアルバムに分ける。画面と再生はその順番を使う。カバーは、曲のパスからコンピレーションを引ける登録表を `albumArt.ts` に持たせ、既存のフックの引数を変えずに共通のカバーを返す。

**Tech Stack:** React + TypeScript（Vitest）、Tauri 2 / Rust（lofty）、SQLite

**Spec:** `docs/superpowers/specs/2026-12-25-compilation-albums-design.md`

## Global Constraints

- 音楽ファイルの書き換え、DB の列の追加、同期プロトコルの変更、Android の変更はしない。
- お気に入りのアルバムのキーはアルバム名のまま。アーティスト画面の区切り方と並びは変えない。
- 文言は ja「さまざまなアーティスト」/ en "Various Artists"。
- コミットは Task 5 の1回だけ（CLAUDE.md の規則どおり、バンプと CHANGELOG を同じコミットに入れるため）。プッシュしない。
- コンピレーションのカバーのキーは artist = `""`、album = アルバム名。別フォルダに同名のコンピレーションが2枚あると、自動取得のカバーとサムネイルは共通になる（許容する）。

## Review Focus

1. コンピレーションの「情報を見る…」でジャンルだけ変えて保存 → 各曲のアーティスト名は変わらない（**現状は全曲が1曲目のアーティスト名でファイルごと上書きされる**）→ Task 4
2. フォルダが分からず、アルバム名もない曲どうし → つながない → Task 1
3. 評価や再生回数の更新で `allTracks` が変わる → カバーを読み直さず、ちらつかない → Task 3
4. 曲ごとに別のカバーを設定済み → 最新の1枚にそろい、リセットで全部消える → Task 3
5. タグの編集でコンピレーションでなくなる → 通常のカバーの決め方に戻る → Task 3

---

### Task 1: 曲をアルバムに分ける

**Files:** Create `src/albumGroup.ts`、Test `src/albumGroup.test.ts`、Modify `src/albumName.ts`

**Interfaces — Produces:**

```ts
// albumName.ts: 曲のあるフォルダのフルパス。ディスク用フォルダなら親。フォルダがなければ null
export function albumFolder(path: string): string | null;

// albumGroup.ts
export type GroupableTrack = Pick<Track, "title" | "artist" | "album" | "album_artist" | "file_path" | "disc_no" | "track_no">;
export interface AlbumGroup<T extends GroupableTrack = Track> {
  album: string;
  tracks: T[];
  compilation: boolean;        // artistOf が2種類以上
  albumArtist: string | null;  // 全曲で同じ（空欄なし）ときだけ
}
export function groupAlbums<T extends GroupableTrack>(tracks: T[]): AlbumGroup<T>[];
```

- [ ] **Step 1: 失敗するテストを書く。** `t(artist, path, over)` ヘルパー（album は既定 "OST"）を使う。

| テスト名 | 入力 | 期待 |
|---|---|---|
| joins artists in one folder | A と B、同じ `/m/OST/` | 1組、`compilation: true` |
| joins disc subfolders | A `/m/OST/Disc 1/`、B `/m/OST/CD2/` | 1組、disc 1 → 2 の順 |
| joins by album artist across folders | 別フォルダ、album_artist `"Various Artists"` と `" various artists "` | 1組 |
| ignores a blank album artist | 別フォルダ、別アーティスト、album_artist は `""` と null | 2組 |
| keeps unrelated Greatest Hits apart | A `/m/A/GH/`、B `/m/B/GH/` | 2組、どちらも `compilation: false` |
| keeps one artist together across folders | A `/m/x/`、A `/m/y/` | 1組、`compilation: false` |
| links transitively | A `/m/x/`、B `/m/x/`、B `/m/y/` | 1組 |
| does not link tracks without a folder | album なし、`a.mp3`（A）と `b.mp3`（B） | 2組 |
| orders a compilation by disc, track, title | track_no 3,1,null,2 | 1,2,3,null |
| albumArtist only when all agree | 全曲 "X" / 一部が空欄 | `"X"` / `null` |

- [ ] **Step 2: 失敗を確認。** `npx vitest run src/albumGroup.test.ts` → モジュールがなく FAIL
- [ ] **Step 3: 実装。** `albumOf` ごとに、アーティスト（`artistOf`）・`albumFolder`・正規化した album_artist（空欄は除く）を鍵に union-find でつなぐ。コンピレーションはディスク（なし=1）→ トラック（なし=最後）→ タイトル順、それ以外は `compareNatural` 順。組の順番は、各組を `compareNatural` で並べた先頭の曲どうしの順。`folderAlbumFromPath` は `albumFolder` を使うようにし、判定を1か所にする。`compareNatural` の引数の型は、必要な項目だけの `Pick` に緩める。
- [ ] **Step 4: 通ることを確認。** `npx vitest run src/albumGroup.test.ts src/albumName.test.ts src/trackSort.test.ts` → PASS

### Task 2: アルバム画面と再生順

**Files:** Modify `src/components/LibraryColumns.tsx`、`src/App.tsx`（`viewTracks`、`albumTracksFor`、`albumArtTracks`）、`src/i18n/locales/{ja,en}.json`。Test `src/components/LibraryColumns.test.tsx`、`src/App.view.test.tsx`

**Interfaces — Consumes:** Task 1 の `groupAlbums`、`AlbumGroup`

- [ ] **Step 1: 失敗するテストを書く。**
  - LibraryColumns（albums 表示、同じフォルダの A track 2・B track 1）: `.album-section` は1つ、見出しに "Various Artists"、行は B → A の順で各行にアーティスト名。
  - 同上で全曲の album_artist が "Eric Clapton" → 見出しは "Eric Clapton"。
  - artists 表示では、これまでの区切りのまま（既存テストが通る）。
  - 別フォルダの "Greatest Hits" 2組 → `.album-section` は2つ。
  - App: アルバムを開いて1曲目を再生し「次へ」→ トラック番号順の2曲目になる。
- [ ] **Step 2: 失敗を確認。** `npx vitest run src/components/LibraryColumns.test.tsx src/App.view.test.tsx`
- [ ] **Step 3: 実装。**
  - `common.variousArtists` を日英に追加。
  - LibraryColumns: albums 表示では `groupAlbums(tracks)`、artists 表示では今の `groupByAlbum` を使う。見出しは、コンピレーションなら `albumArtist ?? t('common.variousArtists')`、それ以外は今のまま。`AlbumSection` の key は先頭の曲の `id` を使う。
  - App: albums の `viewTracks` と `albumTracksFor` は `groupAlbums(…).flatMap(g => g.tracks)`。`albumArtTracks` は今のまま（カバーは Task 3 で共通になる）。
- [ ] **Step 4: 通ることを確認。** 同じコマンド → PASS

### Task 3: 共通のカバー

**Files:** Modify `src/albumArt.ts`、`src/db/covers.ts`、`src/hooks/useArtworkActions.ts`、`src/hooks/useScanFolders.ts`、`src/components/{LibraryView,CoverArt}.tsx`、`src/App.tsx`、`src-tauri/src/{tags,lib,metadata}.rs`。Test は各 `*.test.*` と `tags.rs`

**Interfaces — Produces:**

```ts
// db/covers.ts
export interface AlbumCoverRef { artist: string; album: string }
export async function getLatestAlbumCover(refs: AlbumCoverRef[]): Promise<string | null>; // null でない中で updated_at が最新
export async function setAlbumCovers(refs: AlbumCoverRef[], imageDataUri: string | null): Promise<void>; // 全行に同じ updated_at

// albumArt.ts
export function setCompilations(groups: AlbumGroup[]): void;        // compilation の組だけ登録
export function isCompilationTrack(track: Pick<Track, "file_path">): boolean;
export function albumCoverRefs(track: Track): AlbumCoverRef[];       // 組の全（artist, effectiveAlbum）を重複なしで。通常の曲は1件
```

```rust
// tags.rs（generate_handler! に登録）: 埋め込み画像のある最初のパス
#[tauri::command]
pub async fn first_artwork_path(paths: Vec<String>) -> Result<Option<String>, String>
```

- [ ] **Step 1: 失敗するテストを書く。**
  - `tags.rs`: 画像なし・画像あり・画像ありの3ファイル → 2番目のパス。全部なし、または存在しないパスだけ → `None`。
  - `db.test.ts`: `getLatestAlbumCover` は新しい方を返し、`null` の行は飛ばす。`setAlbumCovers` は全キーに書く。
  - `albumArt.test.ts`（A・B の2曲を `setCompilations` で登録）:
    - どちらの曲でも `useAlbumThumb` は同じ画像。`get_album_thumb` は `{ artist: "", album, path: <first_artwork_path の結果、なければ先頭の曲> }` で呼ぶ。
    - 手動カバーがあれば、それが最優先。
    - `useNowPlayingArtwork(online=true)`: 埋め込みがなければ `fetch_album_art` を `{ artist: "", album }` で呼び、曲のアーティスト名では呼ばない。`online=false` では呼ばない。
    - 同じ組で `setCompilations` を呼び直しても、`invoke` は増えない（Review Focus 3）。
    - `setCompilations([])` の後は、曲のアーティスト名で引き直す（Review Focus 5）。
  - `useArtworkActions.test.ts`: 設定・検索・リセットが `albumCoverRefs` の全件で `setAlbumCovers` を呼ぶ。`handleSetArtwork` は、コンピレーションなら artist `""` でも `clear_album_thumb_cache` を呼ぶ。
  - `LibraryView` / `CoverArt`: コンピレーションの曲でカバーがないとき、アーティスト画像ではなく頭文字を出す（`AlbumThumb` はアルバム名、`TrackCover` は今の規則）。
  - `App.scan.test.tsx`: 同じフォルダの A・B をスキャン → `ensure_album_art` は artist `""` で1回だけ。
- [ ] **Step 2: 失敗を確認。** 上のファイルを `npx vitest run …` と `cargo test tags::` で実行
- [ ] **Step 3: 実装。**
  - `albumArt.ts`: パス → 組の `Map` を持つ。組の署名（アルバム名＋パスの並び）が前回と違うときだけ差し替えて `invalidateAlbumArt()` を呼ぶ。コンピレーションの `cacheKey` は組の先頭のパスを使う。`first_artwork_path` の結果は組ごとに覚え、`invalidateAlbumArt` で消す。
  - `App.tsx`: `allTracks` が変わったら `setCompilations(groupAlbums(allTracks))`。カバー検索の初期の検索語は、コンピレーションならアルバム名だけ。
  - `useScanFolders.ts`: スキャンした曲を `groupAlbums` で分け、コンピレーションは key・artist を組で共通（artist `""`）にする。
  - `metadata.rs`: `itunes_lookup_art` の検索語を `trim()` する。
- [ ] **Step 4: 通ることを確認。** 同じコマンドと `npx vitest run src/tauriCommands.test.ts` → PASS

### Task 4: アルバム情報の保存でアーティスト名を守る

**Files:** Modify `src/components/AlbumInfoModal.tsx`、`src/hooks/useArtworkActions.ts`、`src/i18n/locales/{ja,en}.json`。Test は各 `*.test.*`

**Interfaces — Produces:** `AlbumTagFields.artist?: string`（省略 = 各曲のアーティスト名のまま。`genre` と同じ約束）

- [ ] **Step 1: 失敗するテストを書く。**
  - AlbumInfoModal: アーティストが混在 → 欄は空、placeholder は「さまざまなアーティスト」/ "Various Artists"。ジャンルだけ変えて保存 → `onSave` の fields に `artist` がない。欄に入力して保存 → その値が入る。
  - 混在していないときの表示と保存内容は今のまま。
  - `handleSaveAlbumTags`: `artist` なし → 各曲の `write_track_tags` に、その曲自身の artist が渡る。
  - `artist` なしでアルバム名を変更 → カバーの上書きが、全アーティスト分、新しいアルバム名へ移る。
- [ ] **Step 2: 失敗を確認。** `npx vitest run src/components/AlbumInfoModal.test.tsx src/hooks/useArtworkActions.test.ts`
- [ ] **Step 3: 実装。** 共通の値を返す `commonGenre` と同じ形で `commonArtist` を作り、変更の判定にも使う。カバーの引き継ぎは、曲の（変更前 artist, album）の重複を除いた全件で行う。
- [ ] **Step 4: 通ることを確認。** 同じコマンド → PASS

### Task 5: マニュアル、実機確認、コミット

**Files:** Modify `site/{ja,en}/index.html`、`docs/CHANGELOG.md`、バージョンのファイル一式

- [ ] **Step 1: マニュアル。** 「アルバムカバーを変える（Mac）」の「アーティスト名とアルバム名が同じ曲すべてに効き」を「アルバムの全曲に効き」に、英語も同じ意味に直す。まとめる条件（同じフォルダ、または同じアルバムアーティスト）を1文足す。
- [ ] **Step 2: 全テスト。** `npm run test`、`npx tsc --noEmit`、`cargo test`（`src-tauri`）→ すべて成功
- [ ] **Step 3: 実際のアプリで確認。** `npm run tauri:dev` で、設計書の「確認」2〜4。
- [ ] **Step 4: バンプとコミット。** `npm run version:bump -- minor`（0.46.0）、英語の CHANGELOG（まとめて表示・共通カバー・アーティスト名の上書きの修正）を足し、1つのコミットにする。
