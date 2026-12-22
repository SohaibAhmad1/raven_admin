// Legacy Supabase direct credentials removed (AD-002 / PL-002).
// Admin Dashboard communicates exclusively with the authoritative Express backend via src/lib/api.ts.
export const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID || "";
export const publicAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
