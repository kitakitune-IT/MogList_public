/**
 * このファイルは何をするファイルか:
 * マスコットの見た目に使う画像を対応付ける表(マップ)です。
 *
 * このファイルの中でやっていること:
 * - `MASCOT_IMAGES`: error(失敗)といった「一時的な動作状態」ごとの画像。
 *   タスク数に関わらず共通の表情を使う
 * - `MASCOT_TIER_IMAGES`: Frame33のデザインに基づく「現在のタスク状況」ごとの表情セット。
 *   タスク数(0個/1〜3個/4個以上)と、締切24時間以内のタスクの有無で表情が変わり、
 *   それぞれ以下4パターンを持つ
 *   - normal: 通常時
 *   - hover: マウスを乗せている時、およびスクショボタンを押してから
 *     実際の解析が始まるまでの間(ドラッグ&ドロップ中も含む)
 *   - analyzing: 実際にAI解析APIが処理している間(=「解析中」)
 *   - complete: 解析完了後、ユーザーが「登録」を押して完了メッセージが消えるまでの間
 *   タスク階層は以下の4つ:
 *   - task0: タスクが0個の時
 *   - task1to3: タスクが1〜3個の時
 *   - task4plus: タスクが4個以上の時
 *   - overdue: 締切24時間以内のタスクが1つでもある時(件数の多寡より優先される)。
 *     キー名・画像名は`overdue`だが「急ぎ」の意味で、期限切れ専用の表情差分は存在しない
 */

import moguraFull from './moguta_full.png'
import moguraNormal from './moguta_normal.png'
import overdueAnalyzing from './mog_overdue_analyzing.png'
import overdueComplete from './mog_overdue_complete.png'
import overdueHover from './mog_overdue_hover.png'
import overdueNormal from './mog_overdue_normal.png'
import overduePet from './mog_overdue_pet.png'
import task0Analyzing from './mog_task0_analyzing.png'
import task0Complete from './mog_task0_complete.png'
import task0Hover from './mog_task0_hover.png'
import task0Normal from './mog_task0_normal.png'
import task0Pet from './mog_task0_pet.png'
import task1to3Analyzing from './mog_task1to3_analyzing.png'
import task1to3Complete from './mog_task1to3_complete.png'
import task1to3Hover from './mog_task1to3_hover.png'
import task1to3Normal from './mog_task1to3_normal.png'
import task1to3Pet from './mog_task1to3_pet.png'
import task4plusAnalyzing from './mog_task4plus_analyzing.png'
import task4plusComplete from './mog_task4plus_complete.png'
import task4plusHover from './mog_task4plus_hover.png'
import task4plusNormal from './mog_task4plus_normal.png'
import task4plusPet from './mog_task4plus_pet.png'
import type { MascotState } from '@renderer/stores/mascotStore'
import type { MascotTaskTier } from '@renderer/mascotApp/useMascotTaskTier'

// マスコットの「一時的な動作状態」ごとの画像パス一覧(タスク数に関わらず共通)
export const MASCOT_IMAGES: Record<MascotState, string> = {
  idle: moguraNormal,
  'drag-over': moguraNormal,
  capturing: moguraNormal,
  eating: moguraNormal,
  thinking: moguraNormal,
  success: moguraNormal,
  error: moguraFull
}

interface MascotTierImageSet {
  normal: string
  hover: string
  analyzing: string
  complete: string
  /** よしよし(petting)中専用の画像。既存のhoverとは別の見た目 */
  pet: string
}

// タスク状況(tier)ごとの「通常/ホバー時/解析中/完了/よしよし中」5パターンの画像
export const MASCOT_TIER_IMAGES: Record<MascotTaskTier, MascotTierImageSet> = {
  task0: {
    normal: task0Normal,
    hover: task0Hover,
    analyzing: task0Analyzing,
    complete: task0Complete,
    pet: task0Pet
  },
  task1to3: {
    normal: task1to3Normal,
    hover: task1to3Hover,
    analyzing: task1to3Analyzing,
    complete: task1to3Complete,
    pet: task1to3Pet
  },
  task4plus: {
    normal: task4plusNormal,
    hover: task4plusHover,
    analyzing: task4plusAnalyzing,
    complete: task4plusComplete,
    pet: task4plusPet
  },
  overdue: {
    normal: overdueNormal,
    hover: overdueHover,
    analyzing: overdueAnalyzing,
    complete: overdueComplete,
    pet: overduePet
  }
}
