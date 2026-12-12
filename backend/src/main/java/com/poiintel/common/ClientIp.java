package com.poiintel.common;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 客户端 IP 解析：优先取 X-Forwarded-For 最后一段（由可信反向代理追加），
 * 否则回退 remoteAddr；仅用于限流与审计，不作为鉴权依据。
 */
public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            String last = parts[parts.length - 1].trim();
            if (!last.isEmpty()) {
                return last;
            }
        }
        String remote = request.getRemoteAddr();
        return remote == null || remote.isBlank() ? "unknown" : remote;
    }
}
