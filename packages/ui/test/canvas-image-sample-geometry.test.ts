import { describe, expect, it } from 'vitest'
import { imageSampleGeometry } from '../src/canvas-image-sample-geometry.js'

const source = { width: 400, height: 200 }
const frame = { left: 30, top: -25, width: 200, height: 200 }

describe('畫布圖片色點', () => {
  it('以實際填滿裁切和焦點決定原圖座標，不讓鍵盤移出裁切範圍', () => {
    const box = imageSampleGeometry(source, frame, 'cover', '75% 50%')!
    expect(box.crop).toEqual({ left: 0.375, top: 0, width: 0.5, height: 1 })
    expect(box.sample(30, -25)).toEqual({ x: 150, y: 0 })
    expect(box.sample(229.9, 174.9)).toEqual({ x: 349, y: 199 })
    expect(box.sample(230, 150)).toBeUndefined()
    expect(box.constrain(2, 50)).toEqual({ x: 150, y: 50 })
    expect(box.constrain(400, 200)).toEqual({ x: 349, y: 199 })
    expect(box.marker({ x: 250, y: 100 })).toEqual({ x: 130.5, y: 75.5 })
    expect(box.center({ left: 50, top: 0, right: 100, bottom: 80 })).toEqual({ x: 195, y: 65 })
  })
  it('鍵盤停在裁切邊界，不讓浮點誤差帶入被遮住的相鄰像素', () => {
    const box = imageSampleGeometry(
      { width: 100, height: 50 },
      { ...frame, width: 42, height: 50 },
      'cover',
      '50% 50%',
    )!
    expect(box.constrain(0, 30)).toEqual({ x: 29, y: 30 })
    expect(box.constrain(100, 30)).toEqual({ x: 70, y: 30 })
  })
  it('略過完整顯示時的上下留白，貼齊底部時也以影像區起算', () => {
    const box = imageSampleGeometry(source, frame, 'contain', 'center bottom')!
    expect(box.sample(130, 74.9)).toBeUndefined()
    expect(box.sample(130, 75)).toEqual({ x: 200, y: 0 })
    expect(box.sample(130, 125)).toEqual({ x: 200, y: 100 })
    expect(box.center({ left: 30, top: 0, right: 130, bottom: 74 })).toBeUndefined()
    expect(box.crop).toEqual({ left: 0, top: 0, width: 1, height: 1 })
  })
  it('區分延展、原始尺寸與只縮小，支援像素和 calc 偏移', () => {
    expect(imageSampleGeometry(source, frame, 'fill', '50% 50%')!.sample(80, 100)).toEqual({
      x: 100,
      y: 125,
    })
    expect(
      imageSampleGeometry(source, frame, 'none', 'calc(100% - 10px) 0px')!.sample(30, -25),
    ).toEqual({ x: 210, y: 0 })
    const small = imageSampleGeometry({ width: 80, height: 80 }, frame, 'scale-down', '16px 32px')!
    expect(small.sample(46, 7)).toEqual({ x: 0, y: 0 })
    expect(small.sample(45, 7)).toBeUndefined()
    const large = imageSampleGeometry(source, frame, 'scale-down', 'center')!
    expect(large.sample(130, 25)).toEqual({ x: 200, y: 0 })
  })
  it('尺寸為零、無法可靠解析或整張圖片在框外時不猜色', () => {
    expect(imageSampleGeometry({ ...source, height: 0 }, frame, 'cover', 'center')).toBeUndefined()
    expect(imageSampleGeometry(source, frame, 'contain', 'var(--x) 5px')).toBeUndefined()
    expect(imageSampleGeometry(source, frame, 'cover', '250px 50%')).toBeUndefined()
    expect(imageSampleGeometry(source, frame, 'unknown', '50% 50%')).toBeUndefined()
  })
})
