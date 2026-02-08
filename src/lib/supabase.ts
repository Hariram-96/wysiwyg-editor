import {
  createClient,
  SupabaseClient,
  type Session,
  type User,
} from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Singleton instance
let supabaseInstance: SupabaseClient | null = null;

// Cache for auth calls (1 minute TTL)
const AUTH_CACHE_TTL = 60 * 1000; // 1 minute in milliseconds

interface CachedData<T> {
  data: T;
  timestamp: number;
}

let sessionCache: CachedData<{ session: Session | null } | null> | null = null;
let userCache: CachedData<{ user: User | null } | null> | null = null;

// In-flight request tracking to prevent duplicate simultaneous calls
let sessionPromise: Promise<any> | null = null;
let userPromise: Promise<any> | null = null;

// Create cached auth wrapper
const createCachedAuth = (originalAuth: SupabaseClient["auth"]) => {
  return new Proxy(originalAuth, {
    get(target, prop) {
      if (prop === "getSession") {
        return async () => {
          const now = Date.now();

          // Return cached session if still valid
          if (sessionCache && now - sessionCache.timestamp < AUTH_CACHE_TTL) {
            return { data: sessionCache.data, error: null };
          }

          // If there's already a request in flight, return that promise
          if (sessionPromise) {
            return sessionPromise;
          }

          // Fetch fresh session
          sessionPromise = target.getSession().then((result) => {
            sessionPromise = null;

            // Cache the result
            if (!result.error && result.data) {
              sessionCache = {
                data: result.data,
                timestamp: now,
              };
            }

            return result;
          });

          return sessionPromise;
        };
      }

      if (prop === "getUser") {
        return async () => {
          const now = Date.now();

          // Return cached user if still valid
          if (userCache && now - userCache.timestamp < AUTH_CACHE_TTL) {
            return { data: userCache.data, error: null };
          }

          // If there's already a request in flight, return that promise
          if (userPromise) {
            return userPromise;
          }

          // Fetch fresh user
          userPromise = target.getUser().then((result) => {
            userPromise = null;

            // Cache the result
            if (!result.error && result.data) {
              userCache = {
                data: result.data,
                timestamp: now,
              };
            }

            return result;
          });

          return userPromise;
        };
      }

      if (prop === "signOut") {
        return async (options?: any) => {
          sessionCache = null;
          userCache = null;
          sessionPromise = null;
          userPromise = null;
          // Also clear localStorage to prevent stale refresh token errors
          localStorage.removeItem("everloop-auth-token");
          return target.signOut(options);
        };
      }

      if (prop === "updateUser") {
        return async (attributes: any) => {
          userCache = null;
          sessionCache = null;
          sessionPromise = null;
          userPromise = null;
          return target.updateUser(attributes);
        };
      }

      // Pass through all other methods
      const value = target[prop as keyof typeof target];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
};

// Get or create singleton Supabase instance with caching
const getSupabaseClient = (): SupabaseClient => {
  if (!supabaseInstance) {
    const baseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storageKey: "everloop-auth-token", // Same Key to be used in Supabase Auth across the app
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });

    // Apply caching proxy
    supabaseInstance = new Proxy(baseClient, {
      get(target, prop) {
        if (prop === "auth") {
          return createCachedAuth(target.auth);
        }
        // Pass through all other properties (from, storage, etc.)
        const value = target[prop as keyof typeof target];
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as SupabaseClient;
  }

  return supabaseInstance;
};

export const supabase = getSupabaseClient();
