export type ReunificationKind = 'person' | 'pet';
export type ReunificationDirection = 'missing' | 'found';
export type ReunificationStatus =
  | 'pending_review'
  | 'active'
  | 'potential_match'
  | 'reunited'
  | 'archived'
  | 'rejected';

export type PhotoPublicMode = 'visible' | 'blurred_pending' | 'hidden_minor';
export type AffinityBand = 'alta' | 'media' | 'baja';
export type MatchHumanStatus = 'pending_human_review' | 'confirmed_reunion' | 'dismissed';
export type ClaimStatus =
  | 'pending_verification'
  | 'more_proof_needed'
  | 'authorized_supervised'
  | 'rejected';

export interface PublicReunificationCase {
  id: string;
  case_code: string;
  subject_kind: ReunificationKind;
  direction: ReunificationDirection;
  is_minor: boolean;
  public_display_name: string;
  approximate_age: string;
  species_or_profile: string;
  physical_description: string;
  distinctive_marks: string;
  clothing_or_collar: string;
  province: string;
  canton: string;
  last_seen_zone: string;
  last_seen_at: string;
  photo_public_mode: PhotoPublicMode;
  photo_preview_url: string | null;
  exif_stripped: boolean;
  has_encrypted_contact: boolean;
  has_private_verification_detail: boolean;
  status: ReunificationStatus;
  review_note: string | null;
  reviewed_by_role: string | null;
  expires_at: string;
  created_at: string;
  is_synthetic_demo: boolean;
}

export interface PublicClaimRecord {
  id: string;
  claim_code: string;
  case_id: string;
  case_code: string;
  case_display_name: string;
  subject_kind: ReunificationKind;
  is_minor: boolean;
  relationship_type: string;
  has_encrypted_proof: boolean;
  in_person_id_agreed: boolean;
  status: ClaimStatus;
  reviewer_role: string | null;
  reviewer_note: string | null;
  created_at: string;
}

export interface ReunificationMatchCandidate {
  id: string;
  source_case_id: string;
  source_case_code: string;
  source_display_name: string;
  candidate_case_id: string;
  candidate_case_code: string;
  candidate_display_name: string;
  candidate_province: string;
  candidate_canton: string;
  candidate_direction: ReunificationDirection;
  subject_kind: ReunificationKind;
  affinity_band: AffinityBand;
  matching_signals: string[];
  divergences: string[];
  verification_checklist: string[];
  ai_rationale: string;
  human_status: MatchHumanStatus;
  human_reviewer_role: string | null;
  human_reviewer_note: string | null;
  created_at: string;
}

export interface ReunificationSummary {
  total_cases: number;
  active_persons: number;
  active_pets: number;
  pending_review: number;
  reunited: number;
  pending_ai_matches: number;
  pending_claims: number;
}

export interface ReunificationAuditEntry {
  id: string;
  case_code: string | null;
  actor_role: string;
  action: string;
  details_sanitized: string;
  created_at: string;
}

export interface CreateReunificationPayload {
  subject_kind: ReunificationKind;
  direction: ReunificationDirection;
  is_minor: boolean;
  full_name: string;
  approximate_age: string;
  species_or_profile: string;
  physical_description: string;
  distinctive_marks: string;
  clothing_or_collar: string;
  private_verification_detail?: string;
  province: string;
  canton: string;
  last_seen_zone: string;
  last_seen_at: string;
  reporter_name: string;
  reporter_contact: string;
  photo_data_url?: string | null;
  photo_public_mode?: PhotoPublicMode;
  lopdp_consent_accepted: boolean;
  guardian_authorization: boolean;
}
