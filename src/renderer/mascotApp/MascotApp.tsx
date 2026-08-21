/**
 * このファイルは何をするファイルか:
 * マスコット(もぐた)ウィンドウの中身全体を組み立てる、一番中心となるコンポーネントです。
 * 「クリックでメニューを開く」「ドラッグでウィンドウを移動する」「スクショを撮る」
 * 「画像をドロップされたら解析へ回す」といった、マスコットのすべての振る舞いを
 * ここで実装しています。
 *
 * このファイルの中でやっていること:
 * - マウスのmousedown/mousemove/mouseupを自前で監視し、「クリック(その場でほぼ動かない)」
 *   と「ドラッグ(ウィンドウ移動)」を区別する
 * - クリックと判定したらメニューの開閉を切り替える
 * - ドラッグと判定したらメインプロセスへ新しい座標を伝えてウィンドウを動かす
 * - メニューの「スクショ」ボタン→範囲選択キャプチャ→メインウィンドウへ画像を渡す
 * - メニューの「タスク確認」ボタン→メインウィンドウを開いて課題一覧へ移動させる
 * - メニューの「しまう」ボタン→マスコットウィンドウを隠す(トレイの「もぐたを表示」で復帰できる)
 * - ファイルがドロップされた時のバリデーションと、メインウィンドウへの受け渡し
 * - 状態(idle/eating/thinking/success/error)と、現在のタスク状況(tier、Frame33のデザイン)・
 *   マウスホバーの有無を組み合わせて、表示する画像を1つに決定する
 * - 吹き出し(SpeechBubble)で一言メッセージを一定時間だけ表示する
 */

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { MASCOT_CHARACTER_SIZE, MASCOT_TIER_SIZE_SCALE } from '@shared/constants'
import { MASCOT_IMAGES, MASCOT_TIER_IMAGES } from '@renderer/assets/mascot'
import { DropZone } from '@renderer/components/mascot/DropZone'
import { MascotCharacter } from '@renderer/components/mascot/MascotCharacter'
import { MascotMenu } from '@renderer/components/mascot/MascotMenu'
import { SpeechBubble, type SpeechBubbleVariant } from '@renderer/components/mascot/SpeechBubble'
import { validateAnalysisFile } from '@renderer/lib/imageValidation'
import { useMascotStore } from '@renderer/stores/mascotStore'
import { useMascotChatter } from './useMascotChatter'
import { useMascotTaskTier } from './useMascotTaskTier'

// よしよし判定: ホバー中の移動距離の累計がこの値(px)を超えたら「なでている」とみなす
const PET_MOVE_THRESHOLD_PX = 25
// この時間(ms)以上マウスの動きが止まったら「なでるのをやめた」とみなす
const PET_IDLE_TIMEOUT_MS = 1200

// よしよしされた時にランダムで返す一言
const PET_RESPONSES = ['えへへ、うれしい！', 'もっとなでてー', 'くすぐったいよ〜', 'ありがとう！']

// マウスがこのピクセル数より多く動いたら「ドラッグ」、動かなければ「クリック」とみなす
const CLICK_DRAG_THRESHOLD_PX = 4

// ドラッグ開始時点の、マウス座標とウィンドウ座標を記録しておくための型
interface DragOrigin {
  mouseX: number
  mouseY: number
  winX: number
  winY: number
}

/** 指定した状態(success/error)へ一瞬変化させたあと、自動でidleへ戻すヘルパー関数 */
function flashState(setState: (state: 'success' | 'error') => void, resetToIdle: () => void, kind: 'success' | 'error'): void {
  setState(kind)
  setTimeout(resetToIdle, kind === 'success' ? 900 : 1200)
}

export function MascotApp(): JSX.Element {
  // マスコットの状態(idle等)とメニュー開閉状態はZustandストアで管理する
  const { state, menuOpen, chatterEnabled, setState, setMenuOpen, toggleMenu, toggleChatter } =
    useMascotStore()
  // 現在のタスク状況(0個/1〜3個/4個以上/期限切れあり)。Frame33の表情分岐に使う
  const tier = useMascotTaskTier()
  // よしよし(petting)中かどうか。ホバー中にマウスを一定量動かすとtrueになる
  const [isPetting, setIsPetting] = useState(false)
  // 直前のマウス座標(移動量を測るため)。ホバーが外れたらnullへリセットする
  const lastPetMousePosition = useRef<{ x: number; y: number } | null>(null)
  // ホバー中に動いた距離の累計(1回のmousemoveごとの移動量ではなく、
  // なで始めてからの合計で判定することで、ゆっくり小刻みに動かした場合も
  // 確実に検知できるようにする)
  const petMoveAccumulator = useRef(0)
  // なでる動きが止まったら自動でisPettingをfalseへ戻すためのタイマー
  const petIdleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // スクショプレビューウィンドウが、いままさにドラッグされているかどうか
  // (プレビューはもぐたとは別ウィンドウなので、メインプロセス経由で伝えてもらう)
  const [isScreenshotDragging, setIsScreenshotDragging] = useState(false)
  // 吹き出しに表示するメッセージ(nullなら非表示)。variantで見た目(通常/タスク状況)を切り替える
  const [bubble, setBubble] = useState<{ message: string; variant: SpeechBubbleVariant } | null>(null)
  // ドラッグ開始位置(ドラッグ中でなければnull)
  const dragOrigin = useRef<DragOrigin | null>(null)
  // 現在ドラッグ中かどうかのフラグ
  const isWindowDragging = useRef(false)
  // Cached locally (and kept in sync on every move) so mousedown can attach
  // its mousemove/mouseup listeners synchronously — awaiting an IPC round
  // trip first risks missing a fast click's mouseup entirely.
  // (日本語訳: マウスダウン時に非同期でウィンドウ位置を取得すると、IPCの往復に
  //  かかる時間の間にmouseupが先に発生してしまい、リスナーが間に合わず
  //  クリックを取りこぼす可能性がある。それを避けるため、ウィンドウの現在位置を
  //  ローカルにキャッシュしておき、移動のたびに最新化しておく)
  const lastKnownPosition = useRef({ x: 0, y: 0 })

  const resetToIdle = useCallback(() => setState('idle'), [setState])

  // マウント時に一度、メインプロセスから現在のウィンドウ位置を取得してキャッシュしておく
  useEffect(() => {
    window.mogulis.getMascotPosition().then((position) => {
      lastKnownPosition.current = position
    })
  }, [])

  // 吹き出しにメッセージを表示し、一定時間後に自動で消す。
  // `variant: 'urgent'`(赤系)/`variant: 'notice'`(ピンク系)を指定すると、
  // タスク状況を知らせるセリフだと一目でわかる色にする(なでた時の返事など、それ以外は通常の白のまま)
  const showBubble = useCallback(
    (message: string, options?: { durationMs?: number; variant?: SpeechBubbleVariant }) => {
      const variant = options?.variant ?? 'default'
      setBubble({ message, variant })
      const durationMs = options?.durationMs ?? 2200
      setTimeout(
        () => setBubble((current) => (current?.message === message ? null : current)),
        durationMs
      )
    },
    []
  )

  // 設定ONかつメニュー操作中・処理中でない(=idle)時だけ、30秒サイクルでもぐたがしゃべる
  useMascotChatter(showBubble, chatterEnabled && !menuOpen && state === 'idle')

  // ホバー中にマウスが動いた分だけ距離を積み上げていき、累計が閾値を超えたら
  // 「よしよしされている」とみなす。1イベントごとの移動量だけで判定すると、
  // ゆっくり細かく動かした時(実際の「なでる」動きに近い)に1回あたりの移動量が
  // 閾値未満のまま検知されないことがあったため、累計方式にしている
  const handleCharacterMouseMove = useCallback(
    (event: ReactMouseEvent) => {
      const last = lastPetMousePosition.current
      lastPetMousePosition.current = { x: event.clientX, y: event.clientY }
      clearTimeout(petIdleTimer.current)
      petIdleTimer.current = setTimeout(() => {
        setIsPetting(false)
        petMoveAccumulator.current = 0
      }, PET_IDLE_TIMEOUT_MS)

      if (!last) return
      petMoveAccumulator.current += Math.hypot(event.clientX - last.x, event.clientY - last.y)
      if (petMoveAccumulator.current >= PET_MOVE_THRESHOLD_PX && !isPetting) {
        setIsPetting(true)
        petMoveAccumulator.current = 0
        showBubble(PET_RESPONSES[Math.floor(Math.random() * PET_RESPONSES.length)])
      }
    },
    [isPetting, showBubble]
  )

  // ホバーが外れたら、よしよし状態もリセットする
  const handleCharacterMouseLeave = useCallback(() => {
    setIsPetting(false)
    lastPetMousePosition.current = null
    petMoveAccumulator.current = 0
    clearTimeout(petIdleTimer.current)
  }, [])

  // スクショプレビューがもぐたへドロップされた瞬間、メインプロセスから通知される。
  // ドラッグ&ドロップで画像を渡した時と同じ「食べる」演出を再生する。
  // ここではまだ「解析が完了した」わけではないため、成功フラッシュはせず
  // 「考え中」のまま保持しておく(実際に解析・登録が終わったタイミングは、
  // 下のonMascotEvent購読でメインウィンドウから知らされる)
  useEffect(() => {
    const unsubscribe = window.mogulis.onScreenshotEaten(() => {
      setState('eating')
      showBubble('もぐもぐ…解析するね！')
      setTimeout(() => setState('thinking'), 500)
    })
    return unsubscribe
  }, [setState, showBubble])

  // スクショプレビューウィンドウ(別ウィンドウ)がドラッグされている間を購読する。
  // ドラッグ中は「ホバー時」の表情にして、近づいてきていることに気づいた見た目にする
  useEffect(() => {
    return window.mogulis.onScreenshotDragging(setIsScreenshotDragging)
  }, [])

  // メインウィンドウ側の実際の進行状況(解析完了/失敗、タスク登録完了)を購読し、
  // それに応じた表情に切り替える。「食べた瞬間」ではなく「本当に終わった瞬間」に
  // 反応させることで、解析中はずっと考え中の顔のままにできる。
  // 解析完了後は、ユーザーが確認画面で「登録」を押すまでの間ずっと
  // 「完了」の表情(タスク状況ごとのcomplete画像)を維持し続ける
  // (`success`状態はflashStateのような自動リセットをせず、`task-registered`が
  //  届くまでそのままにしておく)
  useEffect(() => {
    const unsubscribe = window.mogulis.onMascotEvent((mascotEvent) => {
      if (mascotEvent === 'analyzing-started') {
        // ダッシュボード側で画像を選んだ場合は「食べる」演出を経由しないため、
        // ここで直接「考え中」の表情に切り替える
        setState('thinking')
      } else if (mascotEvent === 'analyzing-done') {
        setState('success')
      } else if (mascotEvent === 'analyzing-failed') {
        showBubble('解析に失敗しちゃった…')
        flashState(setState, resetToIdle, 'error')
      } else if (mascotEvent === 'task-registered') {
        // 吹き出しが消えるまでは完了の表情のままにしておく(すでにsuccess状態のはず)
        showBubble('タスク登録できたよ！')
        setTimeout(() => setState('idle'), 2200)
      } else if (mascotEvent === 'review-cancelled') {
        setState('idle')
      }
    })
    return unsubscribe
  }, [setState, resetToIdle, showBubble])

  // Closing the menu on window blur approximates "click outside to close" —
  // the mascot window is tiny and borderless, so clicks outside it never
  // reach this renderer directly.
  // (日本語訳: ウィンドウが「blur(フォーカスを失う)」した時にメニューを閉じることで、
  //  「メニューの外側をクリックしたら閉じる」という挙動を疑似的に実現している。
  //  マスコットウィンドウは小さく枠が無いため、ウィンドウの外側をクリックした場合、
  //  そのクリックイベント自体はこのレンダラーには届かないための工夫)
  useEffect(() => {
    const handleBlur = (): void => setMenuOpen(false)
    window.addEventListener('blur', handleBlur)
    return () => window.removeEventListener('blur', handleBlur)
  }, [setMenuOpen])

  // マウスが動いた時の処理。ドラッグ開始からの移動量を見て、
  // 「クリックの範囲を超えて動いた」ならドラッグとみなし、ウィンドウを追従して動かす
  const handleWindowMouseMove = useCallback((event: MouseEvent) => {
    if (!dragOrigin.current) return
    const dx = event.screenX - dragOrigin.current.mouseX
    const dy = event.screenY - dragOrigin.current.mouseY
    if (Math.abs(dx) > CLICK_DRAG_THRESHOLD_PX || Math.abs(dy) > CLICK_DRAG_THRESHOLD_PX) {
      isWindowDragging.current = true
    }
    if (isWindowDragging.current) {
      const nextPosition = { x: dragOrigin.current.winX + dx, y: dragOrigin.current.winY + dy }
      // 次回のドラッグ開始に備えて、最新位置をキャッシュしておく
      lastKnownPosition.current = nextPosition
      void window.mogulis.moveMascotWindow(nextPosition)
    }
  }, [])

  // マウスボタンを離した時の処理。ドラッグしていなければ「クリックされた」と判断し、
  // メニューの開閉を切り替える。ドラッグしていた場合はメニューは開閉しない。
  const handleWindowMouseUp = useCallback(() => {
    window.removeEventListener('mousemove', handleWindowMouseMove)
    window.removeEventListener('mouseup', handleWindowMouseUp)
    const wasDragging = isWindowDragging.current
    dragOrigin.current = null
    isWindowDragging.current = false
    if (!wasDragging) {
      toggleMenu()
    }
  }, [handleWindowMouseMove, toggleMenu])

  // キャラクターの上でマウスボタンを押した時の処理。
  // ドラッグ開始位置を記録し、以降のmousemove/mouseupをwindow全体で監視し始める。
  const handleCharacterMouseDown = useCallback(
    (event: ReactMouseEvent) => {
      if (event.button !== 0) return // 左クリック以外は無視する
      dragOrigin.current = {
        mouseX: event.screenX,
        mouseY: event.screenY,
        winX: lastKnownPosition.current.x,
        winY: lastKnownPosition.current.y
      }
      isWindowDragging.current = false
      window.addEventListener('mousemove', handleWindowMouseMove)
      window.addEventListener('mouseup', handleWindowMouseUp)
    },
    [handleWindowMouseMove, handleWindowMouseUp]
  )

  // 画像がドラッグされて「キャラクターの上に重なっている状態」かどうかで見た目を切り替える。
  // ただし処理中(capturing/thinking/eating)の場合は状態を上書きしないようにする。
  const handleDragStateChange = useCallback(
    (isDragging: boolean) => {
      if (state === 'capturing' || state === 'thinking' || state === 'eating') return
      setState(isDragging ? 'drag-over' : 'idle')
    },
    [setState, state]
  )

  // 画像ファイルがドロップされた時の処理
  const handleDropFile = useCallback(
    async (file: File) => {
      setMenuOpen(false)
      // ファイル形式・サイズをチェックし、問題があればエラー表示して終了する
      const validation = validateAnalysisFile(file)
      if (!validation.ok) {
        showBubble(validation.message ?? '対応していないファイルだよ');
        flashState(setState, resetToIdle, 'error')
        return
      }

      // 「もぐもぐ食べている」状態の見た目にする
      setState('eating')
      try {
        // ファイルをバイト列に変換し、IPC経由でメインプロセスへ送る
        // (メインプロセス側で一時ファイルとして保存し、メインウィンドウへ引き渡される)
        const buffer = await validation.file.arrayBuffer()
        await window.mogulis.openMainWindowWithImageData({
          name: validation.file.name,
          type: validation.file.type,
          data: buffer
        })
        showBubble('もぐもぐ…解析するね！')
        // まだ解析完了ではないため「考え中」を保持する(本当の完了はonMascotEvent側で扱う)
        setTimeout(() => setState('thinking'), 500)
      } catch {
        showBubble('うまく渡せなかった…もう一度試してね')
        flashState(setState, resetToIdle, 'error')
      }
    },
    [resetToIdle, setState, setMenuOpen, showBubble]
  )

  // メニューの「スクショ」ボタンを押した時の処理。
  // 撮った画像はすぐには解析へ回さず、もぐたの近くにプレビューウィンドウとして
  // 表示するだけにする。実際に「食べる(=解析が始まる)」のは、ユーザー自身が
  // そのプレビューをもぐたへドラッグ&ドロップした時(handleDropFile)。
  const handleScreenshot = useCallback(async () => {
    setMenuOpen(false)
    // 範囲選択オーバーレイが開く準備の間は「ホバー時」と同じ顔にする
    // (まだ実際の解析には入っていないため、`thinking`=解析中の顔にはしない)
    setState('capturing')
    try {
      // 画面の範囲選択スクリーンショットを実行する。キャンセルされたらnullが返る。
      const result = await window.mogulis.captureScreenRegion()
      if (!result) {
        setState('idle')
        return
      }
      await window.mogulis.showScreenshotPreview(result.filePath)
      showBubble('スクショ撮れた！もぐたにドラッグしてね')
      setState('idle')
    } catch {
      showBubble('スクショに失敗しちゃった…')
      flashState(setState, resetToIdle, 'error')
    }
  }, [resetToIdle, setState, setMenuOpen, showBubble])

  // メニューの「タスク確認」ボタンを押した時の処理。メインウィンドウを開いて課題一覧へ移動する
  const handleCheckTasks = useCallback(async () => {
    setMenuOpen(false)
    await window.mogulis.openMainWindowAtRoute('/tasks')
  }, [setMenuOpen])

  const handleText = useCallback(async () => {
    setMenuOpen(false)
    await window.mogulis.openMainWindowAtRoute('/analyze/text')
  }, [setMenuOpen])

  const handlePdf = useCallback(async () => {
    setMenuOpen(false)
    await window.mogulis.openMainWindowAtRoute('/analyze/pdf')
  }, [setMenuOpen])

  // 自動おしゃべりだけを切り替える。Task tier更新や操作feedbackには影響させない
  const handleToggleChatter = useCallback(() => {
    toggleChatter()
  }, [toggleChatter])

  // メニューの「しまう」ボタンを押した時の処理。ウィンドウを隠す(トレイの「もぐたを表示」で復帰できる)
  const handleMinimize = useCallback(async () => {
    setMenuOpen(false)
    await window.mogulis.hideMascotWindow()
  }, [setMenuOpen])

  // 表示する画像を決定する:
  // - 失敗時は共通の困った顔
  // - 登録完了(まだ「登録」を押すまでの間も含む)は、タスク状況(tier)ごとの完了顔
  // - 実際にAI解析APIが処理している間(thinking)は、タスク状況ごとの「解析中」顔
  // - よしよし(petting)中は専用の顔
  // - タスクを食べさせる前(スクショボタンを押してから実際の解析が始まるまでの間の
  //   capturing、ドラッグ&ドロップ中のeating、スクショプレビューが近づいてきている
  //   isScreenshotDragging)は、従来通り「ホバー時」の顔のまま
  // - 単にマウスを乗せただけ(よしよしするほど動かしていない)では見た目を変えない
  // - それ以外は通常の顔
  const tierImages = MASCOT_TIER_IMAGES[tier]
  const imageSrc =
    state === 'error'
      ? MASCOT_IMAGES.error
      : state === 'success'
        ? tierImages.complete
        : state === 'thinking'
          ? tierImages.analyzing
          : isPetting
            ? tierImages.pet
            : state === 'eating' || state === 'capturing' || isScreenshotDragging
              ? tierImages.hover
              : tierImages.normal

  return (
    <div className="relative h-full w-full">
      {/*
        Fixed-size anchor pinned to the bottom-right of the (taller) mascot
        window. The popup menu and speech bubble are positioned relative to
        THIS box (not the full window), so "appear above the character"
        lands within the window's extra headroom instead of being clipped
        by the window's own top edge.
        (日本語訳: マスコットウィンドウ(縦長)の右下に固定された、キャラクター本体サイズの
         枠。ポップアップメニューと吹き出しは「ウィンドウ全体」ではなく「この枠」を
         基準に配置される。これにより、「キャラクターの上に表示する」際に
         ウィンドウの上端で見切れず、確保しておいた余白の中に収まる)
      */}
      <div
        className="absolute bottom-2 right-2"
        style={{
          // タスク状況(tier)に応じて、キャラクター自体の表示サイズも拡大する
          width: MASCOT_CHARACTER_SIZE.width * MASCOT_TIER_SIZE_SCALE[tier],
          height: MASCOT_CHARACTER_SIZE.height * MASCOT_TIER_SIZE_SCALE[tier]
        }}
      >
        <div className="relative h-full w-full">
          {bubble && <SpeechBubble message={bubble.message} variant={bubble.variant} />}
          {menuOpen && (
            <MascotMenu
              onScreenshot={handleScreenshot}
              onText={handleText}
              onPdf={handlePdf}
              onCheckTasks={handleCheckTasks}
              chatterEnabled={chatterEnabled}
              onToggleChatter={handleToggleChatter}
              onMinimize={handleMinimize}
            />
          )}
          <DropZone onDragStateChange={handleDragStateChange} onDropFile={handleDropFile}>
            <MascotCharacter
              state={state}
              imageSrc={imageSrc}
              isPetting={isPetting}
              onMouseDown={handleCharacterMouseDown}
              onMouseLeave={handleCharacterMouseLeave}
              onMouseMove={handleCharacterMouseMove}
            />
          </DropZone>
        </div>
      </div>
    </div>
  )
}
