export type RiskLevel = 'green' | 'yellow' | 'red';
export type Trend = 'up' | 'flat' | 'down';

export interface ScoreConfig {
  degreeWeight: number; // default 0.7
  attendanceWeight: number; // default 0.3
  passPercent: number; // default 50
  declinePoints: number; // default 10
}

export const DEFAULT_SCORE_CONFIG: ScoreConfig = {
  degreeWeight: 0.7,
  attendanceWeight: 0.3,
  passPercent: 50,
  declinePoints: 10,
};

/**
 * How the academic part of a score is assembled (FEATURE-FOLLOWUPS, decision 2).
 * Follow-ups count towards the score beside exams, so the split lives here —
 * one function — and never in a screen or a service.
 */
export interface AcademicShares {
  examsShare: number; // default 60
  followupsShare: number; // default 40
  dailyShare: number; // default 50 (inside follow-ups)
  weeklyShare: number; // default 50 (inside follow-ups)
}

export const DEFAULT_ACADEMIC_SHARES: AcademicShares = {
  examsShare: 60,
  followupsShare: 40,
  dailyShare: 50,
  weeklyShare: 50,
};

export interface AcademicInput {
  examPercents: number[];
  dailyPercents?: number[];
  weeklyPercents?: number[];
  shares?: Partial<AcademicShares>;
}

export interface AcademicAverage {
  examAvg: number | null;
  dailyAvg: number | null;
  weeklyAvg: number | null;
  followupAvg: number | null;
  /** The combined degree percentage the score is built on. */
  avgDegreePct: number | null;
}

/**
 * A normalized weighted average that only counts the kinds that exist: a
 * centre with no follow-ups keeps exactly the old `examAvg`, and a student
 * with follow-ups but no exams still gets an average instead of null.
 */
function blend(parts: { value: number | null; weight: number }[]): number | null {
  const present = parts.filter((part): part is { value: number; weight: number } => part.value != null);
  if (present.length === 0) return null;
  const weights = present.map((part) => (Number.isFinite(part.weight) && part.weight > 0 ? part.weight : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return present.reduce((a, part) => a + part.value, 0) / present.length;
  return present.reduce((acc, part, index) => acc + part.value * weights[index]!, 0) / total;
}

/** Same blend for callers that already hold averages (monthly trend rows). */
export function combineAverages(
  averages: { examAvg: number | null; dailyAvg: number | null; weeklyAvg: number | null },
  shares?: Partial<AcademicShares>,
): AcademicAverage {
  const merged = { ...DEFAULT_ACADEMIC_SHARES, ...(shares ?? {}) };
  const followupAvg = blend([
    { value: averages.dailyAvg, weight: merged.dailyShare },
    { value: averages.weeklyAvg, weight: merged.weeklyShare },
  ]);
  return {
    examAvg: averages.examAvg,
    dailyAvg: averages.dailyAvg,
    weeklyAvg: averages.weeklyAvg,
    followupAvg,
    avgDegreePct: blend([
      { value: averages.examAvg, weight: merged.examsShare },
      { value: followupAvg, weight: merged.followupsShare },
    ]),
  };
}

export function combineAcademic(input: AcademicInput): AcademicAverage {
  return combineAverages(
    {
      examAvg: average(input.examPercents),
      dailyAvg: average(input.dailyPercents ?? []),
      weeklyAvg: average(input.weeklyPercents ?? []),
    },
    input.shares,
  );
}

export interface StudentScoreInput extends AcademicInput {
  /** Percentages (0-100) of each exam, ordered oldest -> newest. */
  examPercents: number[];
  /** Chronological percents of every assessment, for trend and decline. */
  orderedPercents?: number[];
  /** Attendance rate 0-100; null when the student has no sessions yet. */
  attendanceRate: number | null;
  highAbsence: boolean;
  config?: Partial<ScoreConfig>;
}

export interface StudentScore {
  avgDegreePct: number | null;
  examAvgPct: number | null;
  followupAvgPct: number | null;
  dailyAvgPct: number | null;
  weeklyAvgPct: number | null;
  attendanceRate: number | null;
  score: number | null;
  risk: RiskLevel;
  riskReasons: string[];
  trend: Trend;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function calculateTrend(values: number[]): Trend {
  if (values.length < 4) return 'flat';
  const recent = average(values.slice(-2)) ?? 0;
  const previous = average(values.slice(-4, -2)) ?? 0;
  if (recent > previous + 5) return 'up';
  if (recent < previous - 5) return 'down';
  return 'flat';
}

export function isDeclining(values: number[], declinePoints: number): boolean {
  if (values.length < 4) return false;
  const recent = average(values.slice(-2)) ?? 0;
  const previous = average(values.slice(-4, -2)) ?? 0;
  return previous - recent >= declinePoints;
}

export function calculateStudentScore(input: StudentScoreInput): StudentScore {
  const config = { ...DEFAULT_SCORE_CONFIG, ...input.config };
  const academic = combineAcademic(input);
  const avgDegreePct = academic.avgDegreePct;
  const series = input.orderedPercents ?? input.examPercents;
  const attendanceRate = input.attendanceRate;
  const reasons: string[] = [];

  if (input.highAbsence) reasons.push('high_absence');
  if (avgDegreePct != null && avgDegreePct < config.passPercent) reasons.push('low_grades');
  if (isDeclining(series, config.declinePoints)) reasons.push('declining');

  const risk: RiskLevel = reasons.length >= 2 ? 'red' : reasons.length === 1 ? 'yellow' : 'green';

  let score: number | null = null;
  if (avgDegreePct != null && attendanceRate != null) {
    score = avgDegreePct * config.degreeWeight + attendanceRate * config.attendanceWeight;
  } else if (avgDegreePct != null) {
    score = avgDegreePct;
  }

  return {
    avgDegreePct,
    examAvgPct: academic.examAvg,
    followupAvgPct: academic.followupAvg,
    dailyAvgPct: academic.dailyAvg,
    weeklyAvgPct: academic.weeklyAvg,
    attendanceRate,
    score: score == null ? null : Math.round(score * 10) / 10,
    risk,
    riskReasons: reasons,
    trend: calculateTrend(series),
  };
}

export interface GroupScoreInput extends AcademicInput {
  examPercents: number[];
  orderedPercents?: number[];
  attendanceRate: number | null;
  studentsCount: number;
  attendanceRiskPercent?: number; // default 70
  config?: Partial<ScoreConfig>;
}

export function calculateGroupScore(input: GroupScoreInput): StudentScore & { studentsCount: number; stddev: number } {
  const config = { ...DEFAULT_SCORE_CONFIG, ...(input.config ?? {}) };
  const attendanceThreshold = input.attendanceRiskPercent ?? 70;
  const academic = combineAcademic(input);
  const avgDegreePct = academic.avgDegreePct;
  const allPercents = [...input.examPercents, ...(input.dailyPercents ?? []), ...(input.weeklyPercents ?? [])];
  const series = input.orderedPercents ?? allPercents;
  const attendanceRate = input.attendanceRate;
  const reasons: string[] = [];
  if (attendanceRate != null && attendanceRate < attendanceThreshold) reasons.push('low_attendance');
  if (avgDegreePct != null && avgDegreePct < config.passPercent) reasons.push('low_grades');
  if (isDeclining(series, config.declinePoints)) reasons.push('declining');
  const risk: RiskLevel = reasons.length >= 2 ? 'red' : reasons.length === 1 ? 'yellow' : 'green';

  let score: number | null = null;
  if (avgDegreePct != null && attendanceRate != null) {
    score = avgDegreePct * config.degreeWeight + attendanceRate * config.attendanceWeight;
  } else if (avgDegreePct != null) score = avgDegreePct;

  const mean = average(allPercents);
  const stddev =
    mean == null || allPercents.length < 2
      ? 0
      : Math.sqrt(allPercents.reduce((acc, v) => acc + (v - mean) ** 2, 0) / allPercents.length);

  return {
    avgDegreePct,
    examAvgPct: academic.examAvg,
    followupAvgPct: academic.followupAvg,
    dailyAvgPct: academic.dailyAvg,
    weeklyAvgPct: academic.weeklyAvg,
    attendanceRate,
    score: score == null ? null : Math.round(score * 10) / 10,
    risk,
    riskReasons: reasons,
    trend: calculateTrend(series),
    studentsCount: input.studentsCount,
    stddev: Math.round(stddev * 10) / 10,
  };
}

export type GradeBand = 'excellent' | 'veryGood' | 'good' | 'pass' | 'weak';

export function gradeBand(percent: number, passPercent = 50): GradeBand {
  if (percent >= 90) return 'excellent';
  if (percent >= 75) return 'veryGood';
  if (percent >= 60) return 'good';
  if (percent >= passPercent) return 'pass';
  return 'weak';
}

export function scoreColor(percent: number, passPercent = 50, greenAtLeastPct = 85): 'green' | 'amber' | 'red' {
  if (percent >= greenAtLeastPct) return 'green';
  if (percent >= passPercent) return 'amber';
  return 'red';
}
