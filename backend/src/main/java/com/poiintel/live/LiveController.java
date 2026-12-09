package com.poiintel.live;

import java.util.Map;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.poiintel.common.ApiResult;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/live")
@Tag(name = "live", description = "L2 实时层（高德，即取即显、不落库）")
@RequiredArgsConstructor
public class LiveController {

    private final LiveService liveService;

    /** 实时地址（L2）：即取即显不落库，响应头 no-store。 */
    @Operation(summary = "L2 实时地址（高德，不落库）", description = "入参按 WGS-84 解释，内部转 GCJ-02 后请求高德；响应 no-store。触发每日预算或最小间隔闸门时仍返回 200，throttled=true 并给出 error。")
    @GetMapping("/address")
    public ResponseEntity<ApiResult<Map<String, Object>>> address(
            @RequestParam double lng,
            @RequestParam double lat) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResult.ok(liveService.reverseGeocode(lng, lat)));
    }

    /** 实时周边 POI（L2）：本地缺数据时临时补齐，不落库。 */
    @Operation(summary = "L2 实时周边 POI（高德，不落库）", description = "返回坐标统一转回 WGS-84（coord_sys=wgs84）；与输入提示共用搜索配额，服务端单独限流。")
    @GetMapping("/pois")
    public ResponseEntity<ApiResult<Map<String, Object>>> around(
            @RequestParam double lng,
            @RequestParam double lat,
            @RequestParam(defaultValue = "1000") int radius,
            @RequestParam(required = false) String keywords) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResult.ok(liveService.searchAround(lng, lat, radius, keywords)));
    }

    /** 实时周边配套（L2）：学校/医院/地铁/商场按类型归组，不落库。 */
    @Operation(summary = "L2 实时周边配套（高德，不落库）", description = "学校/医院/地铁/商场按类型归组返回，仅供展示，不写表不缓存。")
    @GetMapping("/facilities")
    public ResponseEntity<ApiResult<Map<String, Object>>> facilities(
            @RequestParam double lng,
            @RequestParam double lat,
            @RequestParam(defaultValue = "1000") int radius) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ApiResult.ok(liveService.facilities(lng, lat, radius)));
    }
}
