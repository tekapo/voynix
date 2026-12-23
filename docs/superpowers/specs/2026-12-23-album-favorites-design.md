# アルバムごとのお気に入り 仕様（v0.45.0 想定）

## Context
`_memo/TODO.md`「4. 機能」の未対応「アルバムごとのお気に入り設定」。今の「お気に入り」は曲ごとの 👍（`tracks.favorite`）だけで、アルバムに印を付ける方法がない。アルバムに独立した印を付け、アルバム一覧をお気に入りだけに絞り込めるようにする。

状態: 仕様は承認済み（2026-12-23）。同日に実装。

## 検討した案
| 案 | 結果 |
|---|---|
| **アルバム自体の印** | 採用（ユーザー選択）。曲の評価と混ざらない。新しいテーブルと同期項目が必要 |
| 収録曲をまとめて 👍 | 不採用。曲の「お気に入り」が全曲で埋まり、個別の 👎 も上書きされる |
| 印＋曲の「お気に入り」一覧にも含める | 不採用。曲が一覧に入る理由が見えにくい |

表示は「アルバム一覧で絞り込み」、対象は「Mac＋Android、双方向同期」をユーザーが選択。

## 仕様

### 意味
- オン/オフの2値。👎 に当たるものは作らない。
- 曲の 👍/👎、曲の「お気に入り」一覧、自動リスト、スマートプレイリスト、曲の同期対象には影響しない。
- アイコンは ★（オフは ☆）。曲の 👍 と区別するため。Mac の `Icon` に `star` / `star-filled` が既にある。
- 文言は「お気に入りのアルバムに追加」「お気に入りのアルバムから外す」。

### 何を1枚のアルバムとみなすか
- キーは**一覧のカードと同じアルバム名**（Mac・Android とも `albumOf()`）。大文字小文字も区別し、正規化しない。タグのないアルバムは、Mac が今も同期時に送っているフォルダ名で一致する。
- 制約: 同名で別アーティストのアルバムは、今の一覧で1枚のカードにまとまるため、お気に入りも共通になる。カバーのキー（アーティスト＋アルバム）に合わせると、1枚のカードに印が複数ある状態になるので採らない。

### 画面
**Mac**
```
アルバム   [すべて | ★ お気に入り]  [▦|☰]  [検索]
┌────┐ ┌────┐
│    │ │    │
└────┘ └────┘
★ Album A   Album B
```
- 絞り込みの切り替えは、アルバムのカード一覧とリスト表示の両方に出す。詳細画面とアーティスト画面には出さない。
- 付け外しは3か所: アルバムの右クリックメニュー、詳細画面のヒーロー（シャッフルの隣）、リスト表示のアルバム見出し（「…」の隣）。
- 一覧では該当アルバムの名前の前に ★ を出す。

**Android**
- アルバム一覧の上に「すべて」「★ お気に入り」のチップ。該当する行に ★ を出す。
- 付け外しは、アルバム詳細のヘッダー（シャッフルの隣）の ☆/★ ボタン。
- Android Auto: ライブラリの「お気に入り」の次に「お気に入りのアルバム」を追加。20件を超えたら、既存のアルバム一覧と同じく頭文字で分ける。

**共通**
- 絞り込みと検索は両方を満たすものを出す。並び順は変えない。
- お気に入りが0件なら「お気に入りのアルバムはありません」。検索で0件のときは既存の表示。
- 絞り込みは画面を移動しても保つが、アプリの再起動で「すべて」に戻る（アルバムが消えたように見えるのを防ぐ）。
- Mac のリスト表示で、絞り込み中に選択中のアルバムを外したら、左の一覧からは消えるが右の表示は残す。
- 状態は読み上げにも伝える（トグルは `aria-pressed` / `toggleable`、★ には代替テキスト）。

### データの扱い
- 外したときは行を消さず `favorite = 0` で残す（外した操作も同期するため）。
- アルバムの曲がライブラリから消えても行は残す。一覧には出ず、曲が戻れば印も戻る。
- **改名:** Mac のアルバムの「情報を見る」で名前を変えたら、印を新しい名前へ移す。一部のファイルの更新に失敗したら、旧名の印も残す。新しい名前が既にお気に入りならそのまま。アーティスト名だけの変更では何もしない。
- 曲単体の「情報を見る」や、外部アプリでのタグ変更では移さない。

### 同期
- `updated_at` による後勝ち（曲の 👍 と同じ。同時刻なら手元を優先）。
- Android での変更は、曲の 👍 と同じく次の同期で Mac に届く。
- 片方が旧版でも同期は成功し、アルバムのお気に入りだけが同期されない。両方を更新すれば次の同期で揃う。

### やらないこと
- アーティストのお気に入り、サイドバーやホームへの項目追加、スマートプレイリストの条件、お気に入りアルバムの曲を同期対象にする指定、Echo/Alexa からの再生。
- バックアップへの追加。曲の 👍 も今は含まれていないため、TODO の「バックアップ機能の検討」でまとめて扱う。

## 実装

### Mac
- `src/db/migrations.ts`: 15 を追加。`album_favorites(album TEXT PRIMARY KEY, favorite INTEGER NOT NULL, updated_at INTEGER NOT NULL)`。
- `src/db/albumFavorites.ts`（新規）: 全行の取得、設定、改名時の移動、`applyAlbumFavorites`（`covers.ts` の `applyAlbumCovers` と同じ後勝ち upsert、`batchExecute` を再利用）。`db.ts` から公開する。
- `src/App.tsx`: `refreshPlaylists()` でお気に入りも読む。受信箱の反映後とタグ保存後もここを通るため、読み直しはこの1か所で済む。付け外しの後は `bumpSnapshot()` で同期用データを作り直す。`albums` に絞り込みを足す（`libraryStats` は全体のまま）。
- `src/hooks/useArtworkActions.ts` の `handleSaveAlbumTags`: カバーの引き継ぎの隣で、アルバム名が変わったときに印を移す。
- 画面: `Header.tsx`（`layoutToggle` と同じ形）、`LibraryView.tsx`、`LibraryColumns.tsx`、`CollectionHero.tsx`、`AlbumContextMenu.tsx`、`ja.json` / `en.json`、対応する CSS。
- `CollectionHero` は再生中の再描画を避けるため memo 化されている。渡すコールバックは `onHeroPlay` と同じく参照を固定する。

### 同期
- 項目名は両方向とも `album_favorites: [{ album, favorite, updated_at }]`。
- `src-tauri/src/server.rs`: `SyncSnapshot` と `IncomingStats` に `#[serde(default)]` で追加。`sanitize_snapshot`、`entry_count`、`fields_within_limits` にも足す。
- **長さの上限:** アルバム名は自由な文字列で、上限を超えると送信全体が 400 になり、再生数なども届かなくなる。サーバーの上限は 1024 バイトとし、Android は超える行を送信前に除く。
- `src/types.ts`、`src/db/syncSnapshot.ts`、`src/db/syncStats.ts`（`applyManifestStats` と `applySyncInbox`）。

### Android
- Room を 6→7 に上げる: `AlbumFavoriteEntity`、`AlbumFavoriteDao`（`AlbumCoverDao.upsertIfNewer` と同じ形）、`MIGRATION_6_7`、`schemas/7.json`。
- `SyncDto.kt`、`SyncEngine.kt`: `pushStats` は最初の送信に全行を載せる（曲の 👍 と同じ）。取り込みは `applyAlbumCovers` の隣。
- `LibraryViewModel.kt`（お気に入り名の Flow と切り替え）、`NameListScreen.kt`、`TrackListScreen.kt`、`CollectionHeader.kt`、`VoynixNavGraph.kt`。アルバム以外では、追加する引数を null にしてボタンを出さない。
- `BrowseTree.kt`、`PlaybackService.kt`: フォルダ ID と、20件超の分割用に専用の接頭辞を足す（`albums-index/` を使い回すと全アルバムの一覧に解決されるため）。
- `strings.xml`（values / values-ja）。

## テスト
- **Mac:** マイグレーション15、後勝ち（新しい・古い・同時刻・オフの伝播）、改名（成功・一部失敗・移動先が既にお気に入り）、絞り込み＋検索、各画面の付け外し、曲の `favorite` が変わらないこと。既存の `dbRoundTrip` / `App.view` / `App.sync` / 各コンポーネントのテストに足す。
- **Rust:** 項目のない旧 JSON を読める、マニフェストに載る、件数と長さの上限。
- **Android:** `VoynixDatabaseMigrationTest`（6→7）、DAO の後勝ち、`SyncEnginePushStatsTest`（長すぎる名前を除く）、`SyncEngineRunSyncTest`、`BrowseTreeTest`（20件超を含む）。

## 確認
1. `npm run test`、`cd src-tauri && cargo test`、`cd android-native && ./gradlew testDebugUnitTest` がすべて通る。
2. `npm run tauri:dev`: 3か所で付け外し → ★ と絞り込みに反映 → 再起動後も印が残る → 改名しても印が付いてくる。
3. 実機: Mac で付ける → 同期 → Android に出る。Android で外す → 同期 → Mac でも外れる。Android Auto（DHU）で「お気に入りのアルバム」から再生できる。
4. README（日英）とサイトのマニュアルに追記する。コミットの指示があれば、`npm run version:bump -- minor` と英語の CHANGELOG を含める。
