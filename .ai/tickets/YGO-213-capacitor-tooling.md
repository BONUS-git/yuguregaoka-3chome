# YGO-213 Capacitor の依存を足す
状態: done
M: M6
種類: 道具の追加
担当: ジョブ
親: YGO-150
依存: YGO-212、YGO-218

## 目的
YGO-150 の子。iOS の殻に要る Capacitor の依存を `package.json` に足し、`scripts/prepare.sh` で入るようにする。MVP の受け入れの後に着手する。M6 の範囲と A-01〜A-21 には入らない。

## 範囲
### やること
- `package.json` の `dependencies` にだけ `@capacitor/core`・`@capacitor/cli`・`@capacitor/ios` を、`^`・`~` なしの固定の版で足す。ロックファイルは ADR-0106 の D1 の手順でそろえる: ジョブが変更の中で `npm install --package-lock-only --ignore-scripts` を 1 回試す。作れなければ D2 のとおり、手で書かず、止まった段と出たエラーの行をこのチケットの「確かめた事実」に書く（秘書の準備の段階がロックファイルを作ることは当てにしない）。

### やらないこと
- Xcode の文書（YGO-218）。
- `scripts/` の変更、`package.json` の `engines`・`scripts` の行の変更。
- iOS の雛形・`scripts/build.sh`（YGO-214 が受け持つ）。
- ストアへの配布・署名・アカウントの利用・デプロイ。

## 前回通らなかった原因と避け方
- 原因（前回のコミット fd745d0、ブランチ `feature/ygo-213-capacitor-tooling` の差分とチケットの「確かめた事実」から）:
  - 前回は 1 回の変更に、`package.json` の 3 つの依存（9.2.1）、`package-lock.json`、ADR-0115・`app-shell.md` の直し、Xcode の文書の直しを入れていた。
  - ロックファイルは `npm install --package-lock-only --ignore-scripts` で作れた。CI では `prepare.sh` が 174 パッケージを入れて通った。作れなかった段はない。
  - CI が赤になったのは `check.sh` の initdb の段（G-123・YGO-206 の件）で、依存の追加とは別の理由。
  - 秘書の差し戻しの理由は「検証の手順・事実の行: package.json」。`package.json` は `engines.node` で CI の Node の版を決めるので、検証の手順のファイルとして扱われた。
  - 依存の追加はこのチケットの範囲そのものなので、2 回直しても同じ理由で通らなかった。
- 避け方（上の事実だけを根拠にする）:
  - Xcode と ADR・`app-shell.md` の直しは YGO-218 に分けて先に done にする。このチケットの差分は `dependencies` の 3 行・ロックファイル・このチケットだけにする。
  - `engines` と `scripts` の行、`scripts/` には触れない。
  - 着手の条件: `package.json` の `dependencies` だけの変更に、マスターまたは秘書の承認が要るかが決まっていること。決まる前は着手せず、決まったあと、承認の記録（ある場合）をこのチケットの「確かめた事実」に書いてから着手する。秘書への問いは着手する変更の説明に書く。
  - ロックファイルは ADR-0106 の D1 のとおりジョブが作る。
  - CI の initdb の段の赤は G-123・YGO-206 の件なので、ここでは直さない。
  - MVP の受け入れの後に着手する。

## 受け入れ確認
- [ ] 1. `package.json` の 3 つの依存が固定の版で、ロックファイルの版と一致する
- [ ] 2. `sh scripts/prepare.sh` が 0 で終わり、`node_modules/@capacitor/` の `core`・`cli`・`ios` が入る
- [ ] 3. `sh scripts/check.sh` がネットワークなしで `check: ok` で終わる
- [ ] 4. `scripts/` の命令の行を変えていない
- [ ] 6. 着手の条件（`dependencies` だけの変更に承認が要るかが決まっていること。要るなら、その記録が「確かめた事実」にあること）を満たしてから着手している
- [ ] 5. ロックファイルを作れなかったときは、止まった段とエラーの行がこのチケットの「確かめた事実」に書かれている

## 取り下げ

取り下げ: 秘書（やり方を変えても 1 回の変更で進まなかった）。済んではいない。同じやり方で作り直さない（AUT-106）。
開き直すときは、この節を消す。
