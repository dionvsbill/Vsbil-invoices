// Isolated Supabase bridge for the standalone cabinet designer.
// Shares the app's persisted auth session without running the main app's token-cleanup code.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
const url = "https://tkfuzbbomhzbkkxktwjx.supabase.co";
const key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRrZnV6YmJvbWh6YmtreGt0d2p4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTE4MzUwOTIsImV4cCI6MjA2NzQxMTA5Mn0._bqz5P59FtF3-7FA4hnGX3HZNBK_kL7G-kZkfraP7Xs";
try {
  if (!window.supabase) {
    window.supabase = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "vsbil-auth-storage" }
    });
  }
  window.dispatchEvent(new CustomEvent("vsbil:cabinet-auth-ready"));
} catch (error) {
  console.warn("Cabinet AI sign-in bridge unavailable:", error);
}