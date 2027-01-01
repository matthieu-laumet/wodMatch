export type Division = { price: number };
export type EventMode = { event_mode_slug: string; mode: string; order: number };
export type Tag = { id_tag: number; tag_slug: string; tag_name: string; tag_img?: string | null };
export type Favorite = { id_competition: number };

export type Competition = {
  id: number;
  name: string;
  city: string;
  startDate: string;
  id_competition: number;
  compet_name?: string;
  begin: string;
  end: string;
  img_small?: string;
  location?: string;
  divisions: Division[];
  event_mode: EventMode[];
  tags?: { tag_slug: string }[];
  compet_adresse?: string;
  compet_code_postal?: string;
  compet_ville?: string;
  coordinates?: { lat: number | string; lon: number | string }[];
  // ajoutés par la recherche géographique
  distance?: number;
  queryMatchCity?: string;
};

/** Version réduite de Competition, suffisante pour l'écran Likes & matchs */
export type CompetitionSummary = Pick<Competition, 'id' | 'name' | 'city' | 'startDate' | 'begin' | 'end'>;

export type SearchMode = {
  id_search_mode: number;
  icon: string;
  label_short: string;
};

export type Searching = { gender: string | null; count: number };

export type TeamMember = {
  id_user: number;
  role: string;
  first_name?: string;
  last_name?: string;
  avatar?: string | null;
  club_name?: string | null;
  age: number | null;
};

export type TeamProfile = {
  type: 'team';
  id_team: number;
  name: string;
  bio: string | null;
  objective: string | null;
  division: { id_division: number; name: string | null };
  members: TeamMember[];
  searching: Searching[];
  avg_age: number | null;
  skills: string[];
  objective_skills: string[];
  fun_reps: { label: string; description: string }[];
  photos: string[];
};

// Types de l'écran. Chaque champ indique la table / colonne d'où il viendra.
export type PipelineStep =
  'matched' | 'proposed' | 'on_hold' | 'confirmed' | 'declined' | 'expired' | 'withdrawn' | 'removed' | 'closed';

/** Quelqu'un (ou une team) qui m'a liké : swipes.direction = 'like' */
/** Athlète qui a liké ma team (onglet « Je recrute ») */
export interface Liker {
  id: string;
  name: string;
  avatarVersion: string | null;
  club: string | null;
  age: number | null;
  gender: string | null;
  bio: string | null;
  levels: string[];
  skills: string[];
  competitions: number;
}

/** matches.status -> étape du pipeline */
export interface MatchSummary {
  id: number; // id_match
  id_conversation: number | null;
  name: string;
  step: PipelineStep;
  nextLabel?: string;
  id_user?: number;
  proposedAt?: string | null; // côté « je recrute » uniquement
  otherMatches?: number;      // côté « je recrute » uniquement
  lastMessage?: string | null;  
  idSlot?: number | null;
  gender?: string | null; // côté « je recrute » uniquement
}

export interface Slot {
  // team_slots
  gender: 'F' | 'H' | null;
  filledBy: number | null; // filled_by (null = place libre)
  isOwner?: boolean;
  member: Liker | null;
  id?: number;
}

/** Onglet « Je recrute » : une team que j'ai créée (teams.created_by) */
export interface RecruitItem {
  competition: CompetitionSummary;
  team: {
    id: number;
    name: string;
    division: string;
    id_competition: number;
    slots: Slot[];
    freeSlots: number;
  }
  likers: Liker[]; // swipes vers id_team_to = team.id
  matches: MatchSummary[]; // matches.id_team = team.id
}

/** Onglet « Je rejoins » : je suis seul·e (user_searches.is_active) */
export interface JoinItem {
  competition: CompetitionSummary;
  division: string; // user_search_divisions -> divisions
  searchActive: boolean; // user_searches.is_active
  likers: TeamLiker[]; // teams qui m'ont liké (id_user_to = moi)
  matches: MatchSummary[]; // matches.id_user = moi
}

export type ApiPerson = {
  id: string;                    // id_user
  name: string;
  avatarVersion?: string | null; // avatar_filename, sert aussi de cache-busting
};

export type RecruitMatch = ApiPerson & {
  matchId: number;
  id_conversation: number | null;
  step: PipelineStep;
  proposedAt: string | null;
  otherMatches: number;
  lastMessage?: string | null;
  idSlot?: number | null;
  gender?: string | null;
};

export type AthleteExtras = {
  first_name?: string;
  last_name?: string;
  age?: number | null;
  bio?: string | null;
  club_name?: string | null;
  city?: string | null;
  availability?: string | null;
  level?: string | null;
  experience?: string | null;
  competitions?: number | null;
  levels?: { icon?: string; label: string }[];
  skills?: string[];
  fun_reps?: { label: string; description: string }[];
  photos?: string[];
};

export type CompetRank = {
  id_compet_rank: number;
  id_competition: number;
  compet_name: string;
  compet_end: string | null;
  division_name: string;
  team: string;
  rank: number;
  nb_competitor_by_team?: number;
};

export interface TeamLiker {
  id: string;
  name: string;
}