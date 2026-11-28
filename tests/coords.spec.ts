import { describe, expect, it } from 'vitest'

import { distanceMeters, gcj02ToWgs84, outOfChina, toGcj, toWgs, wgs84ToGcj02 } from '@/lib/coords'

/** 深圳福田（WGS-84），与后端 GeoCoordTest 同一组基准值。 */
const LNG = 114.0579
const LAT = 22.5431

describe('WGS-84 / GCJ-02 坐标转换', () => {
  it('深圳点转为 GCJ-02 后偏移数百米且方向正确', () => {
    const [gcjLng, gcjLat] = wgs84ToGcj02(LNG, LAT)

    expect(gcjLng).not.toBe(LNG)
    expect(gcjLat).not.toBe(LAT)
    // 深圳的 GCJ-02 相对 WGS-84 偏东、偏南，量级约 500 m
    expect(gcjLng).toBeCloseTo(114.063013999, 6)
    expect(gcjLat).toBeCloseTo(22.540382814, 6)
    const meters = distanceMeters(LNG, LAT, gcjLng, gcjLat)
    expect(meters).toBeGreaterThan(100)
    expect(meters).toBeLessThan(1000)
  })

  it('境外坐标原样返回，不做 GCJ-02 加偏', () => {
    expect(outOfChina(139.6917, 35.6895)).toBe(true)
    expect(wgs84ToGcj02(139.6917, 35.6895)).toEqual([139.6917, 35.6895])
    expect(gcj02ToWgs84(139.6917, 35.6895)).toEqual([139.6917, 35.6895])
  })

  it('GCJ-02 → WGS-84 往返误差小于 2 m', () => {
    const [gcjLng, gcjLat] = wgs84ToGcj02(LNG, LAT)
    const [backLng, backLat] = gcj02ToWgs84(gcjLng, gcjLat)

    expect(distanceMeters(LNG, LAT, backLng, backLat)).toBeLessThan(2)
  })

  it('对象形式与元组形式结果一致，便于地图组件调用', () => {
    const gcj = toGcj(LNG, LAT)
    expect([gcj.lng, gcj.lat]).toEqual(wgs84ToGcj02(LNG, LAT))
    const back = toWgs(gcj.lng, gcj.lat)
    expect(back.lng).toBeCloseTo(LNG, 4)
    expect(back.lat).toBeCloseTo(LAT, 4)
  })

  it('距离函数对同一点返回 0，跨 0.01° 经度约 1 km', () => {
    expect(distanceMeters(LNG, LAT, LNG, LAT)).toBe(0)
    expect(distanceMeters(LNG, LAT, LNG + 0.01, LAT)).toBeGreaterThan(1000)
    expect(distanceMeters(LNG, LAT, LNG + 0.01, LAT)).toBeLessThan(1100)
  })
})
