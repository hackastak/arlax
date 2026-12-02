import { getAuth } from "@/lib/auth";


// Better Auth's catch-all handler. `getAuth()` is lazy so build works without env.
export function GET(request: Request) {
  return getAuth().handler(request);
}

export function POST(request: Request) {
  return getAuth().handler(request);
}
