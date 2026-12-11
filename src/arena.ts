export type ArenaCounts = {
  total: number;
  lfg: number;
  active: number;
  paused: number;
  judging: number;
  closed: number;
  rated: number;
  chess_clock: number;
};

export type ArenaStanding = {
  rank: number;
  user: string;
  display_name: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  forfeits: number;
  matches: number;
};

export type ArenaMatch = {
  id: string;
  state: string;
  topic: string;
  created: number;
  turns: number;
  players: string[];
  outcome: string | null;
  winner: string | null;
  rated: boolean;
  chess_clock: boolean;
  link: string;
};

export type ArenaStats = {
  available: boolean;
  reason?: 'not_configured' | 'unavailable';
  organization: string;
  academy: string;
  repository: string;
  ready: boolean;
  updated_at: number | null;
  counts: ArenaCounts | null;
  leaderboard: ArenaStanding[];
  recent_matches: ArenaMatch[];
};

export type ArenaProfile = {
  user: string;
  display_name: string;
  profile_visibility: 'public' | 'private';
  statistics: {
    wins: number;
    losses: number;
    draws: number;
    forfeits: number;
    cancelled: number;
    inconclusive: number;
  };
  matches: {
    match: string;
    state: string;
    topic: string;
    created: number;
    outcome: string | null;
    winner: string | null;
    rated: boolean;
    link: string;
  }[];
  profile: {
    current_competitive_rating?: number | null;
    sample_matches?: number;
    recommendations?: string[];
    training?: { attempts: number } | string;
  } | null;
};

export async function loadArenaStats(): Promise<ArenaStats> {
  const response = await fetch('/api/arena/stats', {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`The Argument Arena request failed with status ${response.status}.`);
  return await response.json() as ArenaStats;
}

export async function loadArenaProfile(userId: string): Promise<ArenaProfile> {
  const response = await fetch(`/api/arena/profiles/${encodeURIComponent(userId)}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`The Argument Arena profile request failed with status ${response.status}.`);
  return await response.json() as ArenaProfile;
}
