# 新しいファイルの自動追加 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 登録済みフォルダに増えたファイルを、Voynix を開いている間、自動でライブラリに追加する。

**Architecture:** Rust の新コマンド `scan_new_files` が、既知のパスを除いた新しいファイルのタグだけを読む。`useScanFolders` の `autoAddNewFiles` がそれを各フォルダのプレイリストの末尾に足す。新フック `useAutoRescan` が、起動後と15分ごとにそれを呼ぶ。既存の曲を消す・書き換える処理は通らない。

**Tech Stack:** Tauri 2 / Rust（walkdir、lofty）、React + TypeScript（Vitest）、SQLite

**Spec:** `docs/superpowers/specs/2026-12-31-auto-rescan-design.md`

## Global Constraints

- 確認は起動の5秒後に1回、その後15分ごと。変更から120秒たっていないファイルと、未ダウンロードのクラウドファイルは見送る。
- 自動追加では `clearPlaylistTracks`・`deleteOrphanedTracksUnder`・`reapplyPlaylistKind` を呼ばない。
- 設定キーは `auto_add_new_files`、初期値オン（`"0"` のときだけオフ）。
- 追加が0件のときと失敗したときは、画面に何も出さない。
- ダウンロード機能、DB の列の追加、同期プロトコルの変更、Android の変更はしない。
- 作業は `auto-add-new-files` ブランチで行う。コミットは Task 4 の1回だけ（CLAUDE.md の規則どおり、バンプと CHANGELOG を同じコミットに入れるため）。プッシュしない。

## Review Focus

1. クラウドのフォルダが一時的に空に見える、または外れている → 曲も再生位置も消えない → Task 2
2. ファイルの日時が未来になっている → 永久に見送られず、追加される → Task 1
3. 自動追加の途中で「すべて再スキャン」やフォルダの登録解除を押す → 同じプレイリストへの書き込みが重ならない → Task 2
4. プレイリストから外した曲 → 15分後に勝手に戻らない → Task 2
5. 設定でオフにしてある → 起動直後の1回も動かない → Task 3

---

### Task 1: 新しいファイルだけを読むコマンド

**Files:** Modify `src-tauri/src/scan.rs`（テストも同ファイル）、`src-tauri/src/lib.rs:303`

**Interfaces — Produces:**

```rust
#[tauri::command]
pub async fn scan_new_files(directory: String, known_paths: Vec<String>) -> Result<ScanResult, String>;

fn list_audio_files(base_dir: &Path) -> Vec<PathBuf>;           // scan_directory の Pass 1 を移す
fn scan_files(files: &[PathBuf], hash_cache: &HashMap<String, (u64, u64, String)>,
              cancel: &AtomicBool, progress: impl Fn(usize, usize)) -> ScanOutcome; // Pass 2 を移す
fn is_settled(mtime: u64, ctime: u64, now: u64) -> bool;        // 秒
fn scan_new_files_blocking(dir: &Path, known: &HashSet<String>, now: u64) -> Result<ScanResult, String>;
```

- [ ] **Step 1: 失敗するテストを書く。** `later()` は現在時刻 + 1000 秒を返すヘルパー（作ったばかりのファイルを「落ち着いた」扱いにする）。

```rust
#[test]
fn is_settled_waits_two_minutes_and_ignores_future_times() {
    assert!(!is_settled(1000, 1000, 1119));
    assert!(is_settled(1000, 1000, 1120));
    assert!(!is_settled(10, 1000, 1010));   // コピー: mtime は古く、ctime は新しい
    assert!(is_settled(9_999, 1000, 1500)); // 未来の mtime
}

#[test]
fn scan_new_files_returns_only_unknown_supported_files() {
    let dir = tempdir().unwrap();
    for n in ["old.mp3", "new.mp3", "temp.webm"] { File::create(dir.path().join(n)).unwrap(); }
    let known = HashSet::from([dir.path().join("old.mp3").to_string_lossy().to_string()]);
    let r = scan_new_files_blocking(dir.path(), &known, later()).unwrap();
    assert_eq!(r.tracks.iter().map(|t| t.file_name.as_str()).collect::<Vec<_>>(), ["new.mp3"]);
    assert_eq!(r.hash_cache.len(), 1);
}

#[test]
fn scan_new_files_skips_a_file_still_being_written() {
    let dir = tempdir().unwrap();
    File::create(dir.path().join("new.mp3")).unwrap();
    let now = later() - 1000;
    assert!(scan_new_files_blocking(dir.path(), &HashSet::new(), now).unwrap().tracks.is_empty());
}

#[test]
fn scan_new_files_rejects_a_missing_folder() {
    let dir = tempdir().unwrap();
    assert!(scan_new_files_blocking(&dir.path().join("gone"), &HashSet::new(), later()).is_err());
}
```

- [ ] **Step 2: 失敗を確認。** `cd src-tauri && cargo test --lib scan::` → 未定義の関数でコンパイルエラー。
- [ ] **Step 3: 実装。** `scan_directory` は `list_audio_files` + `scan_files` を呼ぶだけにし、動作は変えない。
  - `scan_new_files_blocking`: `missing_folder_error` → 一覧 → 既知を除く → `is_dataless` を除く → `is_settled` でないものを除く → 空の `hash_cache` と、専用の `AtomicBool`、何もしない progress で `scan_files`。既知を先に除き、既存の全曲に `metadata` を呼ばない。日時を読めないファイルは見送る。
  - `is_settled`: `now` 以前の日時だけを見て、どれも120秒以上前なら true。ctime は `std::os::unix::fs::MetadataExt::ctime`（unix 以外は mtime を使う）。
  - コマンドは `spawn_blocking` で呼び、`ScanState` を使わない（手動スキャンの中止ボタンと混ざるため）。`lib.rs` の `generate_handler!` に `scan::scan_new_files` を加える。
- [ ] **Step 4: 成功を確認。** 同じコマンド → 既存の scan テストも含めて全て PASS。

### Task 2: 既存の曲に触らずに追加する

**Files:** Modify `src/hooks/useScanFolders.ts`、`src/i18n/locales/{ja,en}.json`、Create `src/hooks/useScanFolders.test.ts`

**Interfaces:**
- Consumes: Task 1 の `scan_new_files`（引数は `{ directory, knownPaths }`）
- Produces: `useScanFolders` の戻り値に `autoAddNewFiles: () => Promise<void>`。`setIsScanning: (value: boolean) => void` の型はそのまま。

- [ ] **Step 1: 失敗するテストを書く。** `test/renderApp` の `invoke` と `resetAppTestMocks`、`initDb` を使い（`App.scan.test.tsx` の冒頭と同じ準備）、`renderHook` で実際の SQLite に対して動かす。共通の準備は、`/m/pod` を podcast で登録し、`a.mp3`・`b.mp3` を入れ、`setPlaylistTrackOrder` で b, a の順にし、`a` を `setTrackPlayState(id, "in_progress", 90)` にする。`scan_new_files` は既定で `c.mp3` を返す。

| テスト名 | 条件 | 期待 |
|---|---|---|
| appends only the new file | 既定 | 並びは b, a, c。`a` の再生位置は 90 のまま。`c` の kind は `podcast`。`knownPaths` に a と b が入る。notify は `("1 new song added", "success")` の1回 |
| leaves existing kinds alone | `a` を `setTrackKind(…, "music")` にしておく | 実行後も `a` は `music` |
| uses the playlist's own kind | フォルダは music、プレイリストは podcast | `c` は `podcast` |
| an empty result removes nothing | `tracks: []` | 曲も並びも同じ。notify と `refreshPlaylists` は呼ばれない |
| one failing folder does not stop the rest | 1つ目のフォルダは reject、2つ目は `c` を返す | 2つ目に `c` が入る。`setError` は呼ばれない |
| does not bring back a removed track | `removeTracksFromPlaylist` で a を外す | `knownPaths` に a が残る。プレイリストに a は戻らない |
| skips a folder without a playlist | `playlist_id` が null | `scan_new_files` を呼ばない |
| does nothing during a manual scan | `setIsScanning(true)` の後 | `scan_new_files` を呼ばない |
| a manual rescan waits for the running add | `scan_new_files` を保留にして `handleRescanFolders()` | 解決するまで `scan_music_dir` が呼ばれない |
| removing a folder waits for the running add | 同上で `handleRemoveScanFolder()` | 解決後にフォルダもプレイリストも消えている |

- [ ] **Step 2: 失敗を確認。** `npx vitest run src/hooks/useScanFolders.test.ts` → `autoAddNewFiles is not a function`。
- [ ] **Step 3: 実装。**
  - `isScanningRef` を持ち、`setIsScanning` は ref と state を同時に更新する関数にする（`useBackup` もこれを使うため、復元中も自動で見送られる）。
  - `autoAddRef: Promise<void> | null`。`autoAddNewFiles` は、手動スキャン中か実行中なら何もしない。それ以外は処理の Promise を入れ、終わったら null に戻す。
  - 処理: フォルダは `getScanFolders()`、プレイリストは `getPlaylists()`、既知のパスは `getAllTracks()` から、始めに1回だけ読む。フォルダごとに try/catch し、失敗は `console.error` のみ。各フォルダの前に `isScanningRef` を見て、手動スキャンが始まっていたら残りをやめる。
  - 種類は「プレイリストの kind が music 以外ならそれ、music ならフォルダの `default_kind`」を `addTracksToPlaylist` の第3引数に渡す。`saveHashCache` も呼ぶ。
  - 1件以上追加したら `refreshPlaylists()` の後に notify。件数はパスの重複を除いて数える。カバーの準備は、追加した曲と同じアルバム名（`albumOf`）の全曲を `getAllTracks()` から集めて `prewarmForTracks` に渡し、待たない。新しい曲だけを渡すと、複数アーティストのアルバムと判定できないため。
  - `registerFolder`・`handleRescanFolders`・`handleRescanFolder`・`handleRemoveScanFolder`・`importXml` は、最初の読み書きの前に `await autoAddRef.current`。
  - 文言 `scanFolders.newFilesAdded`: ja `新しい曲を{{count}}件追加しました`（`_other`）、en `{{count}} new song added` / `{{count}} new songs added`（`_one` / `_other`）。
- [ ] **Step 4: 成功を確認。** `npx vitest run src/hooks/useScanFolders.test.ts src/App.scan.test.tsx src/hooks/useBackup.test.ts src/tauriCommands.test.ts` → PASS。

### Task 3: 定期実行と設定

**Files:** Create `src/hooks/useAutoRescan.ts`、`src/hooks/useAutoRescan.test.ts`。Modify `src/App.tsx`、`src/components/settings/FoldersTab.tsx`、`src/backup.ts`、`src/i18n/locales/{ja,en}.json`。Test `SettingsTabs.test.tsx`、`Modals.test.tsx`（props の追加）、`App.scan.test.tsx`、`backupRoundTrip.test.ts`

**Interfaces:**
- Consumes: Task 2 の `autoAddNewFiles`
- Produces: `useAutoRescan(enabled: boolean, settingsLoaded: boolean, run: () => Promise<void>): void`。`FoldersTabProps` に `autoAddNewFiles: boolean` と `onToggleAutoAddNewFiles: (value: boolean) => void`

- [ ] **Step 1: 失敗するテストを書く。** フックは `vi.useFakeTimers()` を使う。
  - `runs 5 s after settings load, then every 15 min`: 4,999ms で0回、5,000ms で1回、開始から 900,000ms で2回。
  - `never runs while off or before settings load`: `enabled=false`、または `settingsLoaded=false` で1時間進めても0回。
  - `turning it off stops the timer`: オンで1回動いた後にオフで再描画し、1時間進めても1回のまま。
  - `calls the latest run`: 再描画で `run` を差し替えると、新しいほうが呼ばれ、タイマーは延びない。
  - `SettingsTabs`: Music Folders タブの `Add new files automatically` を押すと `onToggleAutoAddNewFiles(false)`。
  - `App.scan`（実時間、timeout 10秒）: フォルダを登録して起動すると、`scan_new_files` の返した曲が一覧に出る。`auto_add_new_files` が `"0"` なら、6秒待っても呼ばれない。
  - `backupRoundTrip`: `auto_add_new_files = "0"` が書き出しと復元で保たれる。
- [ ] **Step 2: 失敗を確認。** `npx vitest run src/hooks/useAutoRescan.test.ts src/components src/App.scan.test.tsx src/backupRoundTrip.test.ts`。
- [ ] **Step 3: 実装。**
  - フックは `useUpdater.ts` のタイマーと同じ形。`run` は ref から読み、effect の依存は `[enabled, settingsLoaded]`。開発版でも動かす（DEV の除外は入れない）。
  - `App.tsx`: `usePersistedSetting("auto_add_new_files", true, raw => raw !== "0", v => v ? "1" : "0")` を足し、`reloadSettings` の `Promise.all` と依存配列に load を加える。`useAutoRescan` は `useScanFolders` の後で呼ぶ。`SettingsModal` に props を渡す。
  - `backup.ts`: `BACKUP_SETTING_KEYS` に追加。
  - `FoldersTab`: フォルダ一覧とボタンの間に、`GeneralTab` の `settings-toggle` と同じ形で置く。

| キー（`settings.`） | ja | en |
|---|---|---|
| `autoAddNewFiles` | 新しいファイルを自動で追加 | Add new files automatically |
| `autoAddNewFilesHint` | Voynix を開いている間、15分ごとにフォルダを確認します。削除やタグの変更は「すべて再スキャン」で反映されます。 | Checks your folders every 15 minutes while Voynix is open. Use Rescan All to pick up deleted files and tag changes. |

- [ ] **Step 4: 成功を確認。** Step 2 のコマンド → PASS。

### Task 4: 説明書・全体確認・コミット

**Files:** Modify `site/ja/index.html:78`、`site/en/index.html:78`、`docs/CHANGELOG.md`、バージョン関連のファイル

- [ ] **Step 1: 説明書。** 78行目の段落の「登録を解除すると」の文の前に1文ずつ加える。
  - ja: `フォルダに増えた曲は、Voynix を開いている間に自動で追加されます（同じ画面でオフにできます）。`
  - en: `Songs you add to a folder later show up automatically while Voynix is open (you can turn this off there).`
- [ ] **Step 2: 全体の確認。** `npm test`、`npm run build`、`cd src-tauri && cargo test` → 全て PASS。
- [ ] **Step 3: 開発版で確認。** `npm run tauri:dev`。テスト用フォルダを登録して mp3 をコピーし、2分以上たってからアプリを起動し直す → 約5秒後に曲が並び、通知が出る。設定のオフも確認する。
- [ ] **Step 4: コミット（ユーザーの指示を受けてから）。** `npm run version:bump -- minor` で 0.48.0 にし、CHANGELOG の先頭に追記する。仕様とこのプランも同じコミットに入れる。

```markdown
## 0.48.0 — <コミットする日>
- Mac: new files in your music folders are added automatically while Voynix is open (checked at launch and every 15 minutes). Existing songs, their order and podcast positions are left alone; deleted files and tag changes still need Rescan All. You can turn it off in Settings → Music Folders.
```

- [ ] **Step 5: リリース後の実機確認（ユーザー）。** 外部のジョブが Podcast フォルダに新しい回を保存した後、Voynix を開いたままでプレイリストの末尾に出ること。
