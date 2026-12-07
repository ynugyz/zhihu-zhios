export type AdapterState = 'success' | 'empty' | 'timeout' | 'rate_limited_429';
export type DemoMode = 'offline' | 'live';
export type LabKind = 'bayes' | 'multiplier' | 'duration' | 'dijkstra' | 'eigen' | 'counterfactual';
export type ClaimSource = 'zhida_summary' | 'answer_excerpt' | 'demo_sample';
export type FallacySource = 'zhida_summary' | 'comment_excerpt' | 'demo_sample';

export interface ZhihuCommentInfo {
  Content: string;
}

export interface ZhihuSearchItem {
  Title: string;
  ContentType: string;
  ContentID: string;
  ContentText: string;
  Url: string;
  CommentCount: number;
  VoteUpCount: number;
  AuthorName: string;
  AuthorAvatar: string;
  AuthorBadge: string;
  AuthorBadgeText: string;
  EditTime: number;
  CommentInfoList?: ZhihuCommentInfo[];
  AuthorityLevel: string;
  RankingScore?: number;
}

export interface ZhihuHotItem {
  Title: string;
  Url: string;
  ThumbnailUrl: string;
  Summary: string;
  topicId?: string;
  heatText?: string;
  category?: string;
}

export interface ZhihuQuestionAnswerItem {
  ContentType: string;
  ContentToken: string;
  Url: string;
  Summary: string;
}

export interface ZhihuCollectionItem {
  ContentType: 'answer' | 'article' | 'question' | 'zvideo' | 'pin';
  Url: string;
  CreatedAt: number;
  FavTime: number;
  LikeCount: number;
  CommentCount: number;
  FavoriteCount: number;
  Title: string;
  Summary: string;
  Favlists: Array<{
    UrlToken: number;
    Title: string;
    Url: string;
  }>;
  Author?: {
    Name: string;
    UrlToken: string;
    Url: string;
    Gender: number;
    Headline: string;
  };
  /** ZhiLab enrichment for instant 1-click verification */
  zhilabTopicId?: string;
  illusionRiskPct?: number;
  illusionReason?: string;
  daysDusty?: number;
}

export interface AnswerCamp {
  id: string;
  campTag: string;
  authorName: string;
  authorHeadline: string;
  voteUpCount: number;
  commentCount: number;
  authorityLevel: string;
  url: string;
  coreClaim: string;
  hiddenPremise: string;
  claimSource?: ClaimSource;
}

export interface BetOption {
  id: string;
  label: string;
  sub: string;
  numericValue: number;
  isCommonTrap?: boolean;
}

export interface CounterfactualLever {
  key: 'p1' | 'p2' | 'p3';
  label: string;
  leftHint: string;
  rightHint: string;
  weight: number;
  defaultVal: number;
}

export interface CounterfactualPreset {
  id: string;
  label: string;
  p1: number;
  p2: number;
  p3: number;
}

export interface CounterfactualSpec {
  leftCampLabel: string;
  rightCampLabel: string;
  proLabel?: string;
  conLabel?: string;
  proThesis?: string;
  conThesis?: string;
  baseScore: number;
  levers: [CounterfactualLever, CounterfactualLever, CounterfactualLever];
  presets: CounterfactualPreset[];
}

export interface ZhiLabTopic {
  id: string;
  category: string;
  featured: boolean;
  shortTitle: string;
  questionTitle: string;
  questionUrl: string;
  heatLabel: string;
  divergenceTag: string;
  labKind: LabKind;
  plateNo: string;
  plateTitle: string;
  plateSubtitleEn: string;
  sisterLab?: {
    kind: 'duration';
    plateNo: string;
    title: string;
    subtitleEn: string;
    switchLabel: string;
    backLabel: string;
    questionSub: string;
  };
  camps: AnswerCamp[];
  commentFallacy: {
    quote: string;
    likes: number;
    flawTag: string;
    source?: FallacySource;
  };
  isDemoSample?: boolean;
  claimSource?: ClaimSource;
  camp1Author?: string;
  camp2Author?: string;
  camp1SourceUrl?: string;
  camp2SourceUrl?: string;
  betConfig: {
    prompt: string;
    unit: string;
    options: [BetOption, BetOption, BetOption];
  };
  falsifyTarget: {
    trapSummary: string;
    verifiedCampIndex: number;
    boundaryFormula: string;
    aphorism: string;
    commentDraft: string;
  };
  counterfactualSpec?: CounterfactualSpec;
  /** Dynamic per-topic fields populated by Zhida single-pass JSON or semantic offline rules */
  betPrompt?: string;
  leverWeights?: [number, number, number];
  recallPoints?: [string, string, string];
  zhidaOneLiner?: string;
  zhidaOneLinerSource?: 'zhida_live' | 'offline_rules';
}

export interface AdapterEnvelope<T> {
  state: AdapterState;
  mode: DemoMode;
  degraded: boolean;
  requiresLiveKey?: boolean;
  sourceUrl?: string;
  source: 'offline_curated' | 'zhihu_live' | 'live_fallback_snapshot';
  banner: string;
  cached: boolean;
  timestamp: number;
  quota?: {
    apiId: string;
    remaining: number | null;
  };
  zhihuRaw: {
    Code: number;
    Message: string;
    Data: unknown;
  };
  data: T;
}

export interface OAuthUserProfile {
  uid: string;
  hash_id: string;
  fullname: string;
  gender: string;
  headline: string;
  description: string;
  avatar_path: string;
  url: string;
}

export interface AuthStatusResponse {
  mode: DemoMode;
  configured: boolean;
  appIdConfigured: boolean;
  loggedIn: boolean;
  demoCollectionAvailable: boolean;
  user: OAuthUserProfile | null;
}

export type RecallGrade = 'green' | 'yellow' | 'red';
export type RecallPointStatus = 'hit' | 'partial' | 'miss';

export interface RecallPointEvaluation {
  label: string;
  status: RecallPointStatus;
  hint: string;
}

export interface RecallSampleChip {
  kind: RecallGrade;
  buttonLabel: string;
  sampleText: string;
}

export interface RecallEvalRequest {
  cardId: string;
  questionTitle?: string;
  requiredPoints?: string[];
  trapKeywords?: string[];
  sourceReference?: string;
  userRecall: string;
  mockState?: 'success' | 'empty' | 'timeout' | '429' | 'rate_limited_429';
  /** Optional dynamic lever labels for CART 05 custom / live topics */
  levers?: string[];
}

export interface RecallEvalResponse {
  ok: true;
  cardId: string;
  grade: RecallGrade;
  gradeLabel: string;
  points: [RecallPointEvaluation, RecallPointEvaluation, RecallPointEvaluation];
  summary: string;
  modeState: AdapterState;
  coachingNote?: string;
  quotaProtected: boolean;
  degraded: boolean;
  banner?: string;
  copiedDetected: boolean;
  trapTriggered: boolean;
  isEmptyInput: boolean;
  hitCount: number;
  evaluationSource: 'deterministic_rules' | 'rules_plus_zhida';
}
