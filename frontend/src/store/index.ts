import { create } from 'zustand';
import type { User, Session, Case, CaseSuggestion } from '@/types';

const PROJ_KEY = 'sw_current_project';

interface AppState {
  user: User | null;
  currentProject: string;
  sessions: Session[];
  cases: Case[];
  caseSuggestions: CaseSuggestion[];
  setUser: (user: User | null) => void;
  setCurrentProject: (projectId: string) => void;
  setSessions: (sessions: Session[]) => void;
  setCases: (cases: Case[]) => void;
  setCaseSuggestions: (suggestions: CaseSuggestion[]) => void;
}

export const useStore = create<AppState>((set) => ({
  user: null,
  currentProject: sessionStorage.getItem(PROJ_KEY) ?? '',
  sessions: [],
  cases: [],
  caseSuggestions: [],
  setUser: (user) => set({ user }),
  setCurrentProject: (projectId) => {
    sessionStorage.setItem(PROJ_KEY, projectId);
    set({ currentProject: projectId });
  },
  setSessions: (sessions) => set({ sessions }),
  setCases: (cases) => set({ cases }),
  setCaseSuggestions: (suggestions) => set({ caseSuggestions: suggestions }),
}));
