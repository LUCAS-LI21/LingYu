package com.poiintel.common;

import java.util.concurrent.ThreadPoolExecutor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 查询日志异步执行器：日志写入不占用接口响应时间；队列有界，过载时丢弃日志而不是拖慢请求。
 */
@Configuration
public class AsyncConfig {

    @Bean("queryLogExecutor")
    public ThreadPoolTaskExecutor queryLogExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(2);
        executor.setQueueCapacity(1_000);
        executor.setThreadNamePrefix("query-log-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.initialize();
        return executor;
    }
}
