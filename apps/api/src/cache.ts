import Redis from "ioredis";
import { config } from "./config";

type Store = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  del(key: string): Promise<void>;
  incr(key: string, windowSec: number): Promise<number>;
  lpushTrim(key: string, value: string, max: number): Promise<void>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  reset(): Promise<void>;
};

class MemoryStore implements Store {
  values = new Map<string, { value: string; exp?: number }>();
  lists = new Map<string, string[]>();
  counters = new Map<string, { n: number; exp: number }>();

  async get(key: string) {
    const row = this.values.get(key);
    if (!row) return null;
    if (row.exp && row.exp < Date.now()) {
      this.values.delete(key);
      return null;
    }
    return row.value;
  }

  async set(key: string, value: string, ttlSec?: number) {
    this.values.set(key, { value, exp: ttlSec ? Date.now() + ttlSec * 1000 : undefined });
  }

  async del(key: string) {
    this.values.delete(key);
    this.lists.delete(key);
  }

  async incr(key: string, windowSec: number) {
    const now = Date.now();
    const row = this.counters.get(key);
    if (!row || row.exp < now) {
      this.counters.set(key, { n: 1, exp: now + windowSec * 1000 });
      return 1;
    }
    row.n += 1;
    return row.n;
  }

  async lpushTrim(key: string, value: string, max: number) {
    const list = this.lists.get(key) ?? [];
    list.unshift(value);
    this.lists.set(key, list.slice(0, max));
  }

  async lrange(key: string, start: number, stop: number) {
    const list = this.lists.get(key) ?? [];
    const end = stop < 0 ? list.length : stop + 1;
    return list.slice(start, end);
  }

  async reset() {
    this.values.clear();
    this.lists.clear();
    this.counters.clear();
  }
}

class RedisStore implements Store {
  constructor(private redis: Redis) {}

  async get(key: string) {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSec?: number) {
    if (ttlSec) await this.redis.set(key, value, "EX", ttlSec);
    else await this.redis.set(key, value);
  }

  async del(key: string) {
    await this.redis.del(key);
  }

  async incr(key: string, windowSec: number) {
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, windowSec);
    return count;
  }

  async lpushTrim(key: string, value: string, max: number) {
    await this.redis.lpush(key, value);
    await this.redis.ltrim(key, 0, max - 1);
  }

  async lrange(key: string, start: number, stop: number) {
    return this.redis.lrange(key, start, stop);
  }

  async reset() {
    const keys = await this.redis.keys(`${config.redisPrefix}:*`);
    if (keys.length) await this.redis.del(...keys);
  }
}

let mode: "redis" | "memory" = "memory";
let store: Store = new MemoryStore();
let opening: Promise<void> | null = null;
let redisClient: Redis | null = null;

async function open() {
  if (opening) return opening;
  opening = (async () => {
    if (!config.redisUrl) {
      mode = "memory";
      store = new MemoryStore();
      return;
    }
    redisClient?.disconnect();
    const redis = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    redis.on("error", () => undefined);
    try {
      await redis.connect();
      const pong = await redis.ping();
      if (pong !== "PONG") throw new Error("Redis did not respond");
      redisClient = redis;
      store = new RedisStore(redis);
      mode = "redis";
    } catch (error) {
      console.warn(`Redis unavailable (${error instanceof Error ? error.message : "error"}). Using in-memory fallback.`);
      mode = "memory";
      store = new MemoryStore();
      redis.disconnect();
      redisClient = null;
    }
  })();
  return opening;
}

export async function closeCache() {
  redisClient?.disconnect();
  redisClient = null;
  opening = null;
}

const prefix = (key: string) => `${config.redisPrefix}:${key}`;

export const cache = {
  mode() {
    return mode;
  },
  async ready() {
    await open();
    return mode;
  },
  async get(key: string) {
    await open();
    return store.get(prefix(key));
  },
  async set(key: string, value: string, ttlSec?: number) {
    await open();
    await store.set(prefix(key), value, ttlSec);
  },
  async del(key: string) {
    await open();
    await store.del(prefix(key));
  },
  async incr(key: string, windowSec: number) {
    await open();
    return store.incr(prefix(key), windowSec);
  },
  async lpushTrim(key: string, value: string, max: number) {
    await open();
    await store.lpushTrim(prefix(key), value, max);
  },
  async lrange(key: string, start: number, stop: number) {
    await open();
    return store.lrange(prefix(key), start, stop);
  },
  async reset() {
    await open();
    await store.reset();
  },
};

export async function rateLimit(key: string, limit: number, windowSec: number) {
  const count = await cache.incr(`rl:${key}`, windowSec);
  return count <= limit;
}
