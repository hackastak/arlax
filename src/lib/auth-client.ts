import { createAuthClient } from "better-auth/react";

// Same-origin API (/api/auth/*), so no baseURL is needed.
export const authClient = createAuthClient();
