/**
 * このファイルは何をするファイルか:
 * 初回起動チュートリアルの各ステップの内容(セリフ・もぐたの表情・ハイライトしたい
 * 実画面の要素)をデータとして持つファイルです。
 *
 * このファイルの中でやっていること:
 * - `OnboardingStep`: 1ステップ分の型(タイトル・本文・もぐた画像・ハイライト対象・
 *   任意の説明用スクリーンショット)
 * - `ONBOARDING_STEPS`: 実際に表示する全ステップの配列
 * - `targetId`が指定されたステップは、Sidebar/TaskListPage側に付けた
 *   `data-onboarding-id`属性を持つ実要素をスポットライトでハイライトする。
 *   `targetId`が無いステップは画面中央にもぐたの吹き出しだけを表示する
 * - `screenshot`が指定されたステップ(Gemini APIキーの取得手順など、moglist自体の
 *   画面には無い外部サイトの操作)は、吹き出しの中にその説明画像を表示する
 * - `externalLink`が指定されたステップは、押すとOSの既定のブラウザでそのURLを
 *   開くリンクボタンを吹き出しに表示する(`window.mogulis.openExternal`経由)
 */

import moguraFull from '@renderer/assets/mascot/moguta_full.png'
import moguraMog from '@renderer/assets/mascot/moguta_mog.png'
import moguraNormal from '@renderer/assets/mascot/moguta_normal.png'
import moguraSmail from '@renderer/assets/mascot/moguta_smail.png'
import aiStudioApiKeys from '@renderer/assets/onboarding/ai_studio_api_keys.png'
import aiStudioCreateKeyModal from '@renderer/assets/onboarding/ai_studio_create_key_modal.png'
import geminiApiDocs from '@renderer/assets/onboarding/gemini_api_docs.png'

export interface OnboardingStep {
  title: string
  body: string
  mascotImage: string
  /** Sidebar/TaskListPage側の`data-onboarding-id`属性の値。省略時は画面中央に表示する */
  targetId?: string
  /** 手順を説明する画面キャプチャ(外部サイトの操作など、moglist内で直接ハイライトできない手順用) */
  screenshot?: string
  /** 押すとOSの既定のブラウザで開く、外部案内ページへのリンク */
  externalLink?: { url: string; label: string }
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    title: 'はじめまして！',
    body: 'ぼく、もぐたです。moglistの使い方を、実際の画面を見せながらいっしょに覚えていこうね。いつでも「スキップ」で終わらせられるよ。',
    mascotImage: moguraSmail
  },
  {
    title: 'ここでタスクを切り替えるよ',
    body: '左のメニューで「今日」「未完了」「完了」「期限切れ」をすぐに切り替えられるよ。まずは「今日」から見てみるのがおすすめ！',
    mascotImage: moguraNormal,
    targetId: 'sidebar-filter-today'
  },
  {
    title: '新しい課題を登録しよう',
    body: 'この＋ボタンから、新しい課題を手入力で登録できるよ。デスクトップのぼくに画像をドラッグ＆ドロップしても、自動で解析して登録できちゃう！',
    mascotImage: moguraMog,
    targetId: 'add-task-button'
  },
  {
    title: 'カレンダーで締切をひとめで',
    body: 'サイドバーのここに、月表示のカレンダーがあるよ。締切がある日には小さな印が付いて、日付をクリックするとその日のタスクだけに絞り込めるんだ。',
    mascotImage: moguraNormal,
    targetId: 'sidebar-calendar'
  },
  {
    title: 'デスクトップのぼくも活用してね',
    body: 'デスクトップに常駐してるぼくをクリックすると、スクショ・テキスト・PDFからの登録メニューが出るよ。よしよししてくれても、ちゃんと反応するからね！',
    mascotImage: moguraFull
  },
  {
    title: 'Gemini APIキーってなに？',
    body: 'スクショから課題を読み取るAIには「Gemini APIキー」が必要なんだ。無料で作れるから、ぼくと一緒に用意しよう！下のリンクから案内ページを開いてみてね。',
    mascotImage: moguraSmail,
    screenshot: geminiApiDocs,
    externalLink: { url: 'https://ai.google.dev/gemini-api/docs/api-key?hl=ja', label: '案内ページを開く' }
  },
  {
    title: 'Google AI Studioでキーを作る',
    body: '案内ページの「Gemini APIキーを作成または表示する」ボタンを押すと、Google AI Studioの「APIキー」画面が開くよ。右上の「APIキーを作成」を押してね。',
    mascotImage: moguraNormal,
    screenshot: aiStudioApiKeys
  },
  {
    title: '名前を付けて作成しよう',
    body: 'キーの名前(例: moglist)を入れて、プロジェクトを選んで「キーを作成」を押せば完成！表示されたキーをコピーしておいてね。',
    mascotImage: moguraMog,
    screenshot: aiStudioCreateKeyModal
  },
  {
    title: 'moglistの設定に貼り付けよう',
    body: 'コピーしたキーは、ここ「設定」のGemini APIキー欄に貼り付けて保存してね。これでぼくがスクショを読めるようになるよ！このチュートリアルも、ここからいつでも見返せるからね。',
    mascotImage: moguraSmail,
    targetId: 'sidebar-settings'
  },
  {
    title: 'さあ、はじめよう！',
    body: 'これで基本はバッチリ。さっそく最初の課題を登録してみよう！わからなくなったら、いつでも設定からぼくを呼び出してね。',
    mascotImage: moguraMog
  }
]
