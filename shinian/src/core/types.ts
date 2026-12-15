// 十年之约 · 领域类型
// 原则：用户原话、模型解释、程序评分分开存放；学习状态只由程序更新。

export type ProfileId = 'me' | 'sample' | 'test';

/** 一次作答时这道题的“帮助/过程”来源 */
export type ProcessLabel =
  | 'independent' // 独立完成：作答前没有任何提示
  | 'prompted' // 只被追问了理由（没有给方向）
  | 'with_clue' // 得到线索后作答
  | 'after_method' // 看过方法后作答
  | 'after_answer' // 看过答案或示范后复述
  | 'ai_did' // AI 代做
  | 'transcribed' // 单纯转写或照着念
  | 'unknown'; // 过程未知

export type Outcome =
  | 'correct_reasoned' // 结论对、理由成立
  | 'correct_unreasoned' // 结论对、没有理由或理由不成立
  | 'wrong'
  | 'partial'
  | 'no_response' // 没有回应
  | 'set_aside' // 暂时放下
  | 'objection'; // 提出了合理异议（不算对错）

export type HelpKind =
  | 'clue' // 最少的提示
  | 'pause_frame' // 定格画面（也是线索）
  | 'demo' // 看了演示/示范
  | 'full' // 完整讲解
  | 'answer' // 直接给答案
  | 'ai_did'; // AI 代做

export interface Help {
  id: string;
  kind: HelpKind;
  stepId: string;
  text: string;
  at: number;
}

export type InputVia = 'tapped' | 'typed' | 'dictated';

export interface Turn {
  id: string;
  who: 'tutor' | 'me' | 'system';
  text: string;
  at: number;
  stepId: string;
  /** 导师消息的分层内容（推导、图示、出处、延伸），默认收起 */
  layers?: { title: string; body: string }[];
  tone?: 'normal' | 'quiet' | 'breakthrough' | 'note';
}

export type SessionStatus = 'active' | 'paused' | 'done' | 'set_aside';

export interface SimState {
  scene: 'original' | 'variant';
  t: number;
  straight: boolean;
  /** 学习者答题前是否看过演示（会记为帮助） */
  previewed: boolean;
  freezeAt?: number;
}

export interface Session {
  id: string;
  lessonId: string;
  title: string;
  status: SessionStatus;
  stepId: string;
  seed: number;
  turns: Turn[];
  helps: Help[];
  draft: string;
  draftAt?: number;
  /** 学习者第一句真正说过的话 */
  firstUtterance?: string;
  sim: SimState;
  ideaIds: string[];
  attemptIds: string[];
  blankCount: number;
  pausedAt?: number;
  /** 下次从哪一步开始（给人看） */
  resumeHint?: string;
  createdAt: number;
  updatedAt: number;
  conversationId: string;
  simulated: boolean;
}

export interface Revision {
  at: number;
  field: string;
  from: string;
  to: string;
  reason: string;
  by: 'appeal' | 'user' | 'system';
}

export interface Attempt {
  id: string;
  sessionId?: string;
  groupId?: string;
  itemId: string;
  itemVersion: string;
  family: string;
  domain: string;
  mode: 'lesson' | 'retest' | 'recall' | 'activity';
  allowedTools: string[];
  /** 原话（逐字保存） */
  text: string;
  via: InputVia;
  choice?: string;
  reasonKind?: ReasonKind;
  reasonText?: string;
  interpretedBy: 'rules' | 'model' | 'tap';
  process: ProcessLabel;
  helpsBefore: HelpKind[];
  outcome: Outcome;
  /** 首答：本题第一次作答 */
  isFirst: boolean;
  createdAt: number;
  realDay: string;
  simulated: boolean;
  revisions: Revision[];
  /** 学习者自己更正：“这句其实是我照着念的” */
  selfMarkedTranscribed?: boolean;
  stepId?: string;
  simT?: number;
}

export type ReasonKind = 'time' | 'distance' | 'speed' | 'guess' | 'missing_info' | 'total' | 'other' | 'none';

export type Intent =
  | 'answer'
  | 'objection'
  | 'blank'
  | 'demo'
  | 'full'
  | 'pause'
  | 'stop_forever'
  | 'appeal'
  | 'delegate'
  | 'learn'
  | 'search'
  | 'own_question'
  | 'unclear';

export interface Interpretation {
  intent: Intent;
  choice?: string;
  combination?: boolean;
  reasonKind?: ReasonKind;
  reasonText?: string;
  objectionTopic?: string;
  /** 学习者原话里的一个具体细节，用来回应 */
  detail?: string;
  source: 'rules' | 'model';
  /** 模型给出的回应措辞（程序核对后才会使用） */
  replyDraft?: string;
}

export interface RecallCard {
  id: string;
  sessionId?: string;
  lessonId?: string;
  projectId?: string;
  title: string;
  question: string;
  myWords: string;
  rule: string;
  signals: string;
  howTo: string;
  misuse: string;
  counterexample: string;
  toVerify: string;
  source: string;
  materialVersion: string;
  recallQuestion: string;
  recallAnswer: string;
  createdAt: number;
  updatedAt: number;
  edited: boolean;
}

export type IntervalKey = '5m' | '30m' | 'later' | '1d' | '3d' | '7d' | '15d' | '30d' | '60d';

export interface ReviewEntry {
  at: number;
  result: 'independent' | 'with_help' | 'failed' | 'skipped';
  tired?: boolean;
  interval: IntervalKey;
  reason: string;
  simulated: boolean;
}

export interface ReviewItem {
  id: string;
  cardId: string;
  family: string;
  dueAt: number;
  interval: IntervalKey;
  /** 到期时做什么：回想题，或换材料的独立复测 */
  kind: 'recall' | 'retest';
  history: ReviewEntry[];
  status: 'scheduled' | 'done' | 'off';
  target: Target;
  reason: string;
  createdAt: number;
}

export type Target =
  | { kind: 'session'; id: string; stepId?: string }
  | { kind: 'review'; id: string }
  | { kind: 'retest'; family: string }
  | { kind: 'card'; id: string }
  | { kind: 'work'; id: string };

export type WorkKind =
  | 'decision_record'
  | 'corrected_notice'
  | 'experiment_record'
  | 'comparison_table'
  | 'model'
  | 'design_decision'
  | 'check_report'
  | 'observation';

export interface Work {
  id: string;
  kind: WorkKind;
  projectId: string;
  sessionId?: string;
  title: string;
  question: string;
  firstDraft: string;
  basis: string;
  modifications: { at: number; text: string }[];
  myContribution: string;
  aiContribution: string;
  result: string;
  unresolved: string;
  /** 进度与是否独立完成：AI 代做的成果不能记作独立完成 */
  independent: boolean;
  target?: Target;
  createdAt: number;
  updatedAt: number;
}

export interface Idea {
  id: string;
  text: string;
  myWords: string;
  sessionId?: string;
  projectId?: string;
  howToTest: string;
  status: 'pending' | 'tested' | 'dropped';
  result?: string;
  createdAt: number;
}

export type MemoryScope = 'collab' | 'personal' | 'project' | 'experience';
export type MemoryApplies = 'session' | 'project' | 'user';
export type MemoryStatus = 'confirmed' | 'inferred' | 'pending' | 'verified' | 'invalid' | 'revoked' | 'disabled';

export interface Memory {
  id: string;
  scope: MemoryScope;
  applies: MemoryApplies;
  projectId?: string;
  conversationId?: string;
  title: string;
  body: string;
  happened?: string;
  cause?: string;
  /** 触发信号：任务里出现这些词或类型时考虑使用 */
  signals?: string[];
  action?: string;
  checks?: CheckAction[];
  verify?: string;
  notApplicable?: string;
  status: MemoryStatus;
  basis: string;
  nextTrigger?: string;
  verifications: { at: number; result: 'applied' | 'helped' | 'no_difference' | 'harmed'; note: string }[];
  source: { kind: 'user_said' | 'system' | 'observed'; text: string; at: number };
  revisions: Revision[];
  createdAt: number;
  updatedAt: number;
}

export type CheckAction =
  | 'render'
  | 'static_inspect'
  | 'run_pause_resume'
  | 'run_double_start'
  | 'run_exit_reopen'
  | 'title_only';

export interface CheckFinding {
  action: CheckAction;
  label: string;
  expected: string;
  actual: string;
  pass: boolean;
  log: string[];
}

export interface CheckReport {
  id: string;
  projectId: string;
  taskText: string;
  version: string;
  memoryUsed: string[];
  planned: CheckAction[];
  findings: CheckFinding[];
  unverified: string[];
  verdict: 'ready' | 'not_ready' | 'unverified' | 'edited';
  summary: string;
  planner: 'rules' | 'model';
  runtime: boolean;
  createdAt: number;
  conversationId: string;
}

export interface Project {
  id: string;
  title: string;
  kind: 'lesson' | 'own' | 'practice';
  material?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReminderSettings {
  noon: { on: boolean; time: string };
  evening: { on: boolean; time: string };
  preset: { on: boolean; time: string; total: number; used: number; startDay?: string };
  quiet: { start: string; end: string };
  snoozedUntil?: number;
  stoppedAll: boolean;
  pausedDay?: string;
  system: boolean;
}

export interface ReminderLogEntry {
  key: string;
  at: number;
  slot: 'noon' | 'evening' | 'preset' | 'due';
  target?: Target;
  channel: 'in_app' | 'system';
}

export interface Consent {
  cloudModel: 'unasked' | 'yes' | 'no';
  mic: 'unasked' | 'yes' | 'no';
  notifications: 'unasked' | 'yes' | 'no';
}

export interface Settings {
  reducedMotion: 'system' | 'on' | 'off';
  haptics: boolean;
  textScale: number;
  dailyModelLimit: number;
}

export interface Meta {
  schemaVersion: number;
  profileId: ProfileId;
  createdAt: number;
  clockOffsetMs: number;
  modelCallsDay?: string;
  modelCalls: number;
  likes: { id: string; text: string; status: 'confirmed' | 'inferred'; at: number }[];
  strengths: { id: string; text: string; basis: string; at: number }[];
  /** 推测过、被本人否认的“喜欢做”，不再提 */
  notLikes?: string[];
  /** 方向：第一周、这个月、下一个作品，本人可以随时改 */
  path?: { week: string; month: string; work: string; updatedAt: number };
  todayPickOverride?: { day: string; key: string };
}

export interface RetestGroup {
  id: string;
  family: string;
  items: RetestItem[];
  answers: Record<string, string>;
  /** 每题作答前已显示的时间，用来判断是否“没回应” */
  startedAt: number;
  finishedAt?: number;
  attemptIds: string[];
  seed: number;
  simulated: boolean;
  reviewId?: string;
}

export interface RetestItem {
  id: string;
  version: string;
  domain: string;
  role: 'same_structure' | 'missing_info' | 'total_only' | 'transfer';
  prompt: string;
  table?: { head: string[]; rows: string[][] };
  options: { id: string; label: string }[];
  correct: string;
  /** 程序复算的过程（收齐答案后才展示） */
  solution: string;
  allowedTools: string[];
}

export interface AppState {
  meta: Meta;
  settings: Settings;
  consent: Consent;
  reminders: ReminderSettings;
  sessions: Record<string, Session>;
  attempts: Record<string, Attempt>;
  cards: Record<string, RecallCard>;
  reviews: Record<string, ReviewItem>;
  works: Record<string, Work>;
  ideas: Record<string, Idea>;
  memories: Record<string, Memory>;
  projects: Record<string, Project>;
  reports: Record<string, CheckReport>;
  retests: Record<string, RetestGroup>;
  reminderLog: Record<string, ReminderLogEntry>;
  /** 学习者带来的材料与问题 */
  questions: Record<string, OwnQuestion>;
}

export interface OwnQuestion {
  id: string;
  text: string;
  material: string;
  mode: 'delegate' | 'learn' | 'save';
  reply: string;
  replySource: 'rules' | 'model' | 'none';
  /** 材料里像指令的句子（只当内容，不执行） */
  embeddedInstructions: string[];
  createdAt: number;
}

export const COLLECTIONS = [
  'sessions',
  'attempts',
  'cards',
  'reviews',
  'works',
  'ideas',
  'memories',
  'projects',
  'reports',
  'retests',
  'reminderLog',
  'questions',
] as const;
export type CollectionName = (typeof COLLECTIONS)[number];
export const SINGLETONS = ['meta', 'settings', 'consent', 'reminders'] as const;
export type SingletonName = (typeof SINGLETONS)[number];
