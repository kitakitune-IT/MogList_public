/**
 * このファイルは何をするファイルか:
 * 解析結果確認画面などで、元になったスクリーンショット画像をプレビュー表示する
 * 小さな共通コンポーネントです。
 *
 * このファイルの中でやっていること:
 * - 受け取った画像URL(src)を、registration.png通りの正方形に近い薄いグレーの
 *   ボックスの中に表示する(画像は縦横比を保ったまま収める)
 */

interface ImagePreviewProps {
  src: string
  alt?: string
}

export function ImagePreview({ src, alt = '元画像' }: ImagePreviewProps): JSX.Element {
  return (
    <div className="flex h-80 items-center justify-center overflow-hidden rounded-xl bg-secondary/20">
      <img src={src} alt={alt} className="h-full w-full object-contain" />
    </div>
  )
}
