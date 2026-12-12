import { createApiClient } from "@snapglint/shared";

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL || "/backend",
});
