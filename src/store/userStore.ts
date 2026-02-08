import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { persist } from "zustand/middleware";

// Define state and actions interfaces
interface UserState extends Partial<Session> {}

interface UserActions {
  session: Session | null;
  setSession: (session: Session) => void;
}

// Combined store type
type UserStore = UserState & UserActions;

export const useUser = create<UserStore>()(
  persist(
    (set) => ({
      session: null,
      setSession: (session: Session) => set({ session }), 
    }),
    {
      name: "user",
    }
  )
);
