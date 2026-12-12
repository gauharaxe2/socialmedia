process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://snapglint:snapglint@127.0.0.1:5432/snapglint_test";
process.env.JWT_SECRET = "test-secret-test-secret";
process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";
process.env.REDIS_PREFIX = "snapglint-test";
process.env.UPLOAD_DIR = "/tmp/snapglint-test-uploads";
process.env.PUBLIC_BASE_URL = "http://127.0.0.1:4000";
process.env.STORAGE_PROVIDER = "local";
process.env.API_PORT = "0";
