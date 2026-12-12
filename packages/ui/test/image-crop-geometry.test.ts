import { describe, expect, it } from 'vitest'
import {
  focusFromCropOrigin,
  getImageCrop,
  getImageObjectCrop,
  panImageCrop,
} from '../src/image-crop-geometry.js'

const landscape = { width: 1600, height: 800 }
const portraitFrame = { width: 180, height: 240 }
const point = { x: 75, y: 12.5 }

describe('圖片填滿裁切與平移', () => {
  it('比較圖片實際保留的範圍，涵蓋不縮放與原圖完整呈現', () => {
    expect(
      getImageObjectCrop(
        { width: 480, height: 320 },
        { width: 240, height: 160 },
        'none',
        '75% 25%',
      ),
    ).toEqual({
      left: 0.375,
      top: 0.125,
      width: 0.5,
      height: 0.5,
    })
    for (const fit of ['contain', 'fill', 'scale-down']) {
      expect(getImageObjectCrop(landscape, portraitFrame, fit, 'right bottom')).toEqual({
        left: 0,
        top: 0,
        width: 1,
        height: 1,
      })
    }
    expect(getImageObjectCrop(landscape, portraitFrame, 'cover', '75% 12.5%')).toEqual(
      getImageCrop(landscape, portraitFrame, 'cover', point),
    )
    expect(
      getImageObjectCrop(landscape, portraitFrame, 'cover', 'right 12px bottom 4px'),
    ).toBeUndefined()
  })
  it('按照剩餘寬度定位直式框中實際看見的原圖範圍', () => {
    const crop = getImageCrop(landscape, portraitFrame, 'cover', point)
    // At scale 0.3 the image is 480 px wide. Its left edge is 225 px outside the frame.
    expect(crop).toEqual({ left: 225 / 480, top: 0, width: 180 / 480, height: 1 })
    expect(getImageCrop(landscape, portraitFrame, 'cover', { x: 100, y: 0 })?.left).toBe(0.625)
    expect(getImageCrop(landscape, portraitFrame, 'cover', { x: 0, y: 100 })?.left).toBe(0)
  })

  it('橫式框只裁上下，原圖放大兩倍像素也維持相同構圖', () => {
    const frame = { width: 300, height: 150 }
    const focus = { x: 60, y: 25 }
    const crop = { left: 0, top: 0.1875, width: 1, height: 0.25 }
    expect(getImageCrop({ width: 600, height: 1200 }, frame, 'cover', focus)).toEqual(crop)
    expect(getImageCrop({ width: 1200, height: 2400 }, frame, 'cover', focus)).toEqual(crop)
    expect(panImageCrop(crop, focus, frame, 299, -112.5)).toEqual({ x: 60, y: 50 })
  })

  it('依預覽的溢出距離平移，邊界可反向拖曳且不改另一軸', () => {
    const crop = getImageCrop(landscape, portraitFrame, 'cover', point)!
    const preview = { width: 90, height: 120 }
    // 90 visible pixels out of 240. Dragging 75 px right reduces alignment by 50%.
    expect(panImageCrop(crop, point, preview, 75, 109)).toEqual({ x: 25, y: 12.5 })
    expect(panImageCrop(crop, point, preview, 0, -89)).toEqual(point)
    expect(panImageCrop(crop, point, preview, 500, 0)).toEqual({ x: 0, y: 12.5 })
    expect(panImageCrop(crop, point, preview, -500, 0)).toEqual({ x: 100, y: 12.5 })
    expect(panImageCrop(crop, { x: 0, y: 12.5 }, preview, -30, 0)).toEqual({ x: 20, y: 12.5 })
  })

  it('在原圖上移動裁切框時依原圖剩餘空間換算焦點，並保留完整顯示的軸', () => {
    const crop = getImageCrop(landscape, portraitFrame, 'cover', point)!
    expect(focusFromCropOrigin(crop, point, { x: 0.25, y: -0.4 })).toEqual({ x: 40, y: 12.5 })
    expect(focusFromCropOrigin(crop, point, { x: 0.9, y: 0.6 })).toEqual({ x: 100, y: 12.5 })
    expect(focusFromCropOrigin(crop, point, { x: -0.2, y: 0 })).toEqual({ x: 0, y: 12.5 })
    const both = { left: 0.1, top: 0.2, width: 0.5, height: 0.2 }
    expect(focusFromCropOrigin(both, point, { x: 0.125, y: 0.3 })).toEqual({ x: 25, y: 37.5 })
  })

  it('極寬海報的小範圍與分數像素的預覽也可逆推位移', () => {
    const source = { width: 40000, height: 100 }
    const frame = { width: 27.5, height: 110 }
    const crop = getImageCrop(source, frame, 'cover', point)!
    expect(crop.width).toBeCloseTo(1 / 1600, 10)
    expect(crop.left + crop.width).toBeLessThan(1)
    const dx = 0.1 * (44000 - 27.5)
    expect(panImageCrop(crop, point, frame, dx, 0)?.x).toBeCloseTo(65, 10)
  })

  it('相同比例、沒有 cover、無法解讀的焦點或尺寸不提供裁切', () => {
    expect(
      getImageCrop(landscape, { width: 183.25, height: 91.625 }, 'cover', point),
    ).toBeUndefined()
    for (const fit of ['contain', 'scale-down', 'fill', 'none', 'var(--fit)']) {
      expect(getImageCrop(landscape, portraitFrame, fit, point)).toBeUndefined()
    }
    expect(getImageCrop(landscape, portraitFrame, 'cover', undefined)).toBeUndefined()
    expect(getImageCrop(landscape, portraitFrame, 'cover', { x: -1, y: 40 })).toBeUndefined()
    const crop = getImageCrop(landscape, portraitFrame, 'cover', point)!
    for (const bad of [0, -1, NaN, Infinity]) {
      const invalidSize = { width: 200, height: bad }
      expect(getImageCrop(landscape, invalidSize, 'cover', point)).toBeUndefined()
      expect(getImageCrop(invalidSize, portraitFrame, 'cover', point)).toBeUndefined()
      expect(panImageCrop(crop, point, invalidSize, 12, 0)).toBeUndefined()
    }
    expect(panImageCrop(crop, point, portraitFrame, NaN, 0)).toBeUndefined()
  })
})
