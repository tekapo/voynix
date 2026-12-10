# スキップ数のカウントと、よくスキップする曲の自動リスト除外（v0.44.0）

## Context
`_memo/TODO.md` の未対応「スキップ数をカウントする」。目的は、よく飛ばす曲を自動リスト（よく再生する曲・最近追加・最近再生）から外すこと（ユーザーが A 案を選択）。除外の基準は設定で変えられるようにする（回数と「再生数より多いときだけ」のオン/オフ）。今はスキップをどこにも記録していない。再生数は `play_events`（追記のみのログ、同期では両端末の記録を合わせる）から算出しているので、スキップも同じ形にする。

## 検討した案
- **A. 自動で除外する（採用）:** 3つの自動リストから、よく飛ばす曲を外す。👎 の除外と同じ仕組みに乗り、何もしなくても効く。理由が見えにくい分は、スキップ数の表示で補う。
- **B. スマートプレイリストの条件にする:** 基準を自分で組めるが、条件を組んだリストにしか効かない。
- **C. A と B の両方:** 作る量とテストが最も多い。

除外の基準は、回数の指定と「再生数より多いときだけ」のオン/オフを設定にする（回数だけを変える案、比率で決める案は不採用）。

## 決めたこと
- **スキップとして数える:** 再生数が付く前（`shouldCountPlay` の前）に、ユーザーが「次へ」を押したとき。読み込み済みの曲（再生中か一時停止中）に限り、ポッドキャストは除く。
  - 数えないもの: 前へ、キューや一覧からの選曲、最後まで再生、自動送り（ギャップレス・読み込み失敗）。
- **除外の条件:** 次の3つをすべて満たす曲。
  - 設定がオン
  - `skip_count >= 最小回数`
  - 「再生数より多いときだけ」がオンなら `skip_count > play_count`
  
  👍 の曲は外さない。除外は3つの自動リスト（と Android Auto の同じ3つ）だけに効く。
- **設定:** Mac と Android で別々に持つ。設定キーは次の3つ。

  | キー | 中身 | 既定 |
  |---|---|---|
  | `exclude_skipped_from_lists` | `"0"`/`"1"` | オン（`"0"` 以外はオン） |
  | `skip_exclude_min` | 1〜10 | 3（不正な値は3） |
  | `skip_exclude_more_than_plays` | `"0"`/`"1"` | オン |

  UI は次の形。
  ```
  [✓] よくスキップする曲を自動リストから除外
      スキップ [ 3 ▾] 回以上で除外
      [✓] 再生数より多いときだけ
  ```
  主スイッチがオフの間、下の2つは無効表示にする。
- **表示:**
  - Mac の「情報を見る」: 再生数のチップの隣にスキップ数のチップを出す。除外中なら「自動リストから除外中」と出す。
  - Android の曲の行: 「2回再生済み · 5回スキップ」（スキップ数が0のときは出さない）。
  - 一覧に新しい列は足さない。
- **同期:** 新しいテーブル `skip_events` を作り、`play_events` と同じ「追記のみ・重複排除」で両方向に同期する。古い版の相手とは、フィールドが無い場合の既定値で互換を保つ。

## 実装

### 共通のデータ（Mac）
- `src/db/migrations.ts`: マイグレーション14を追加する。
  - `skip_events(id TEXT PK, track_key, skipped_at INTEGER, device_id)` を作る。
  - インデックスは `idx_skip_events_key(track_key)` と、重複排除用の UNIQUE `(device_id, skipped_at, track_key)`。
- `src/db/tracks.ts`:
  - `TRACK_COLUMNS_WITH_STATS` に `skip_count` のサブクエリを足す。`playlists.ts` も同じ定数を使っている。
  - `recordSkipEvent(trackKey)` を追加する（`recordPlayEvent` と同じ形）。
  - `updateTrackTags` の re-key に `UPDATE skip_events` を足す（:306 付近）。
- `src/types.ts`:
  - `Track.skip_count?`
  - `SyncSkipEvent`
  - `SyncSnapshot.skip_events?`（古い相手からは届かない）
  - `IncomingStats.skips?`
- `src/smartLists.ts`:
  - `SkipRule {enabled, min, moreThanPlays}` と純関数 `isOftenSkipped(track, rule)` を追加する。
  - `visible()` と3つのリスト関数、`libraryListTracks` に、`{excludeDisliked, skipRule}` の形の options を渡す。既存の呼び出し側（`App.tsx:1136` 付近、`syncSnapshot.ts:50`）を直す。
- `src/db/settings.ts`: 3つのキーと、その getter・parser を追加する。`src/backup.ts` の `BACKUP_SETTING_KEYS` にも足す。
- `src/db/syncSnapshot.ts`: `skip_events` を出し、自動リストの算出に skipRule を使う。
- `src/db/syncStats.ts`:
  - `insertSkipEventsBatch` を追加する（`insertPlayEventsBatch` と同じ形）。
  - `applyManifestStats` と `applySyncInbox` で、スキップの記録も取り込む。
- `src/statsMerge.ts`: 同期のモデルに `skip_events` と `mergeEvents` 相当を足す。

### Mac の記録と UI
- `src/App.tsx`: `userNext()` を新しく作り、ユーザー操作の「次へ」を全部これに置き換える。
  - 置き換える呼び出し元: プレイヤーバー :1501、キーボード :867、`useMediaSession` :851、Dock :1012。
  - 中身: `loadedTrackIdRef.current === currentTrack.id`、ポッドキャストでない、`!playCountedRef.current` のときだけ、`ensureTrackKey` → `recordSkipEvent` を投げっぱなしで走らせてから `playAdjacent(1)`。
  - 自動送り（`onEnded`、:802 の読み込み失敗、`onEngineAdvanced`）は変えない。
- 設定は `usePersistedSetting` で3つ持つ（`EXCLUDE_DISLIKED_KEY` :152 と同じ形）。値が変わったら、書き込み後に `bumpSnapshot()` を呼ぶ（`useSyncServer.ts:121` の書き方）。同じ漏れがある `excludeDisliked` もついでに直す。
- `src/components/settings/LibraryTab.tsx`: :54 の 👎 の項目の下に UI を追加する。props は `SettingsModal.tsx` と `App.tsx:1660` を通して渡す。回数の選択は、`SyncTab.tsx:55` の `<select>` の書き方にならう。
- `src/components/TrackInfoModal.tsx:266`: スキップのチップと「除外中」を出す。
- i18n: `ja.json`・`en.json` に、設定3つ、ヒント、`trackInfo.skips`、`trackInfo.excludedFromLists` を足す。

### Rust（同期サーバー）
- `src-tauri/src/server.rs`:
  - `SkipEvent` 構造体を追加する。
  - `SyncSnapshot.skip_events` と `IncomingStats.skips` は `#[serde(default)]` にする。
  - `sanitize_snapshot`、`fields_within_limits`、`entry_count` に新しいフィールドを足す。テストのフィクスチャも直す。

### Android
- `data/db/`:
  - `SkipEventEntity` を追加する（`PlayEventEntity` と同じ形）。
  - `SkipEventDao` を追加する（`insert`/`insertAll` は IGNORE、`getLocalSkipEventsSince`）。
  - `VoynixDatabase` を v6 にして `MIGRATION_5_6` を書き、`schemas/6.json` を出力する。
  - `TrackWithStats.skipCount` を足し、`TrackDao.observeAllWithStats`・`PlaylistDao.observePlaylistTracks` にサブクエリを足す。
- `logic/SmartLists.kt`: キー3つ、parser、`SkipRule`、`isOftenSkipped` を足し、`visible()` を拡張する（Mac と同じ規則）。
- `library/LibraryViewModel.kt:79` と `playback/BrowseTree.kt`・`PlaybackService.kt:274`: skipRule を読んで、リストの算出に渡す。
- `playback/PlayerController.kt:672` `next()`: `advance` の前で、現在の曲がある・ポッドキャストでない・`!countedCurrentTrack` なら `recordSkip()` を呼ぶ。`recordSkip()` は `recordPlay()` と同じ形。
  - 通知、Auto、ウィジェット、Bluetooth も `QueuePlayer` から `next()` に来るので、ここ1か所で足りる。
- `sync/SyncDto.kt`:
  - `SkipEventDto` を追加する。
  - `SyncSnapshotDto.skipEvents` は `@SerialName("skip_events")`、既定は空。
  - `IncomingStatsDto.skips` は既定は空。
- `sync/SyncEngine.kt`:
  - `pushStats` で、スキップの記録も `lastPush` 以降の差分で送る（1日1回の全送りも同じ扱い）。チャンクは既存の上限を共有する。
  - `applyManifestStats` で、スキップの記録も取り込む。
- `ui/settings/SettingsScreen.kt:137`: スイッチと `DropdownMenu`（1〜10、`LanguageSetting` の形）とスイッチを置く。主スイッチがオフの間、下の2つは無効にする。
- `ui/tracks/TrackRow.kt:55`: スキップ数を足す。
- `strings.xml`（values / values-ja）を足す。

## テスト
- **Mac（vitest）:**
  - `smartLists.test.ts`: 除外の条件を確認する（境界値、再生数の条件のオン/オフ、👍 は除外しない、設定オフ）。
  - `db.test.ts`/`dbRoundTrip.test.ts`: マイグレーション14、`skip_count` の算出、取り込みの重複排除、re-key。
  - `statsMerge.test.ts`
  - `App.test.tsx`: 次へで記録される／再生数が付いた後は記録しない／`onEnded` では記録しない。
  - `TrackInfoModal.test.tsx`、`SettingsTabs.test.tsx`
- **Rust:**
  - `skip_events`/`skips` が無い古い JSON を読める。
  - 上限のチェックに数えられる。
  - stats endpoint の受信箱に入る。
- **Android:**
  - `VoynixDatabaseMigrationTest`（5→6）
  - `SmartListsTest`、`BrowseTreeTest`
  - `PlayerControllerTest`: next で記録される／再生数が付いた後と自然終了では記録しない／ポッドキャストは記録しない。
  - `SyncEnginePushStatsTest`/`SyncEngineRunSyncTest`: 送信と取り込み。
  - `TrackDaoTest`: `skipCount`。

## 確認
1. `npm run test`、`cd src-tauri && cargo test`、`cd android-native && ./gradlew testDebugUnitTest` をすべて通す。
2. `npm run tauri:dev` で、曲を数秒で「次へ」×3 → 情報を見るにスキップ3が出る → 再生数0の曲なら「最近再生」などから消える／設定の回数を5にすると戻る。
3. コミットは CLAUDE.md の規則に従い、`npm run version:bump -- minor`（0.44.0）と CHANGELOG（英語）を含める。設計メモを `docs/superpowers/specs/2026-12-04-skip-count-design.md` として同じコミットに入れる。プッシュは指示があるまでしない。
4. 終わったら `_memo/TODO.md` を更新する（未対応から「実機確認待ち」へ）。メモリにも記録する。
