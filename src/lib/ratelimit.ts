import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "./redis";

export const rateLimitPerIp = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(100, "1 m"), // 100 requests per minute per IP
  analytics: true,
});

