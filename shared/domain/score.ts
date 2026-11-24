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

export interface StudentScoreInput {
  /** Percentages (0-100) of each exam, ordered oldest -> newest. */
  examPercents: number[];
  /** Attendance rate 0-100; null when the student has no sessions yet. */
  attendanceRate: number | null;
  highAbsence: boolean;
  config?: Partial<ScoreConfig>;
}

export interface StudentScore {
  avgDegreePct: number | null;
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
  const avgDegreePct = average(input.examPercents);
  const attendanceRate = input.attendanceRate;
  const reasons: string[] = [];

  if (input.highAbsence) reasons.push('high_absence');
  if (avgDegreePct != null && avgDegreePct < config.passPercent) reasons.push('low_grades');
  if (isDeclining(input.examPercents, config.declinePoints)) reasons.push('declining');

  const risk: RiskLevel = reasons.length >= 2 ? 'red' : reasons.length === 1 ? 'yellow' : 'green';

  let score: number | null = null;
  if (avgDegreePct != null && attendanceRate != null) {
    score = avgDegreePct * config.degreeWeight + attendanceRate * config.attendanceWeight;
  } else if (avgDegreePct != null) {
    score = avgDegreePct;
  }

  return {
    avgDegreePct,
    attendanceRate,
    score: score == null ? null : Math.round(score * 10) / 10,
    risk,
    riskReasons: reasons,
    trend: calculateTrend(input.examPercents),
  };
}

export interface GroupScoreInput {
  examPercents: number[];
  attendanceRate: number | null;
  studentsCount: number;
  attendanceRiskPercent?: number; // default 70
  config?: Partial<ScoreConfig>;
}

export function calculateGroupScore(input: GroupScoreInput): StudentScore & { studentsCount: number; stddev: number } {
  const config = { ...DEFAULT_SCORE_CONFIG, ...(input.config ?? {}) };
  const attendanceThreshold = input.attendanceRiskPercent ?? 70;
  const avgDegreePct = average(input.examPercents);
  const attendanceRate = input.attendanceRate;
  const reasons: string[] = [];
  if (attendanceRate != null && attendanceRate < attendanceThreshold) reasons.push('low_attendance');
  if (avgDegreePct != null && avgDegreePct < config.passPercent) reasons.push('low_grades');
  if (isDeclining(input.examPercents, config.declinePoints)) reasons.push('declining');
  const risk: RiskLevel = reasons.length >= 2 ? 'red' : reasons.length === 1 ? 'yellow' : 'green';

  let score: number | null = null;
  if (avgDegreePct != null && attendanceRate != null) {
    score = avgDegreePct * config.degreeWeight + attendanceRate * config.attendanceWeight;
  } else if (avgDegreePct != null) score = avgDegreePct;

  const mean = average(input.examPercents);
  const stddev =
    mean == null || input.examPercents.length < 2
      ? 0
      : Math.sqrt(input.examPercents.reduce((acc, v) => acc + (v - mean) ** 2, 0) / input.examPercents.length);

  return {
    avgDegreePct,
    attendanceRate,
    score: score == null ? null : Math.round(score * 10) / 10,
    risk,
    riskReasons: reasons,
    trend: calculateTrend(input.examPercents),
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
