import { GoogleGenAI } from '@google/genai';
import type { GeminiApiError } from './gemini';

let cachedDecisionsClient: GoogleGenAI | null = null;
let cachedDecisionsKey: string | undefined;

/**
 * Dedicated Decisions API client configured with apiVersion: "v1beta"
 * (required in @google/genai >= 3.0.0 because Decisions API is v1beta-only).
 */
export function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please attach your API key in Settings > Secrets.'
    ) as GeminiApiError;
    err.status = 500;
    throw err;
  }
  if (!cachedDecisionsClient || cachedDecisionsKey !== apiKey) {
    cachedDecisionsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedDecisionsKey = apiKey;
  }
  return cachedDecisionsClient;
}

export type CallActionCategory =
  | 'restock_pitch'
  | 'rcpa_defense'
  | 'clinical_detailing'
  | 'schedule_setup'
  | 'relationship_call'
  | 'other';

export interface DecisionCandidateInput {
  id: string;
  label: string;
  subtitle?: string;
  doctorSr?: number;
  payload: Record<string, unknown>;
}

export interface ScoredDecisionItem {
  id: string;
  label: string;
  subtitle?: string;
  doctorSr?: number;
  urgentFollowup: {
    probability: number;
    confidence: number;
    isUrgent: boolean;
  };
  actionCategory: {
    choice: CallActionCategory;
    confidence: number;
    probabilities: Record<string, number>;
  };
  priorityScore: {
    score: number;
    maxScore: number;
    normalized: number;
    topLevelLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
}

export const PRIORITY_RUBRIC_CRITERIA: string[] = [
  'Routine maintenance: already visited with no stock warnings, steady relationship, and no urgent cues.',
  'Low urgency: can wait for the next regular weekly cycle without risk to prescriptions or stock.',
  'Moderate priority: unscheduled doctor, minor gap, or worth checking during the next area visit.',
  'High priority: overdue visit, low pharmacy stock warning, active follow-up note, or mild competitor shift.',
  'Critical priority: out-of-stock pharmacy, strong competitor displacement, missed high-value Class A call, or urgent doctor request.',
];

export const ACTION_CATEGORY_CRITERIA: Record<CallActionCategory, string> = {
  restock_pitch: 'Pharmacy stock is low or out of stock and needs an immediate replenishment or scheme pitch.',
  rcpa_defense: 'Competitor brand pressure, low own Rx share in RCPA audit, or substitution risk at the chemist.',
  clinical_detailing: 'Doctor asked for clinical evidence, molecule comparison, dosing updates, or new brand detailing.',
  schedule_setup: 'No call day or OPD timing is assigned yet, or the visit schedule needs to be booked/adjusted.',
  relationship_call: 'Routine courtesy check-in or steady prescriber maintenance with no urgent alert.',
  other: 'Anything outside these pharmaceutical territory call categories.',
};

const VALID_CATEGORIES = new Set<string>(Object.keys(ACTION_CATEGORY_CRITERIA));

function normalizeCategory(raw: string): CallActionCategory {
  return VALID_CATEGORIES.has(raw) ? (raw as CallActionCategory) : 'other';
}

async function evaluateOneItem(
  decisionsAi: GoogleGenAI,
  item: DecisionCandidateInput
): Promise<ScoredDecisionItem> {
  const inputText = JSON.stringify({
    record_label: item.label,
    context: item.subtitle ?? '',
    details: item.payload,
  });

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-2',
    input: inputText,
    questions: {
      urgent_followup: {
        type: 'noul',
        instructions:
          'Does this doctor call or field note require urgent follow-up by the medical representative within the next 24 to 48 hours?',
        criteria: {
          true_description:
            'Out-of-stock or very low stock alert, strong competitor switching, explicit urgent request in notes, or overdue high-priority Class A call.',
          false_description:
            'Already visited cleanly, routine steady prescriber, no stock alerts, or unhurried general information.',
        },
      },
      action_category: {
        type: 'choice',
        instructions:
          'Which single best next action category fits this doctor call record or field note?',
        criteria: ACTION_CATEGORY_CRITERIA,
      },
      priority_score: {
        type: 'score',
        instructions:
          'How urgent and high-priority is this doctor visit or field note for the medical representative right now?',
        criteria: PRIORITY_RUBRIC_CRITERIA,
      },
    },
  });

  const answers = result.answers;
  if (!answers) {
    const blockedReason = result.prompt_feedback?.block_reason;
    const err = new Error(
      blockedReason
        ? `Scoring request was blocked (${blockedReason}).`
        : 'Decisions API returned no answers.'
    ) as GeminiApiError;
    err.status = 400;
    throw err;
  }

  const urgentAns = answers.urgent_followup;
  const catAns = answers.action_category;
  const scoreAns = answers.priority_score;

  if (urgentAns?.type !== 'noul' || catAns?.type !== 'choice' || scoreAns?.type !== 'score') {
    throw new Error('Decisions API returned an unexpected answer format.');
  }

  const maxScore = PRIORITY_RUBRIC_CRITERIA.length - 1;
  const topLevelEntry = Object.entries(scoreAns.probabilities ?? {}).sort(
    ([, a], [, b]) => b - a
  )[0];
  const topLevelKey = topLevelEntry?.[0] ?? String(Math.round(scoreAns.score));
  const topLevelLabel =
    scoreAns.legend?.[topLevelKey] ??
    PRIORITY_RUBRIC_CRITERIA[Math.round(scoreAns.score)] ??
    '';

  return {
    id: item.id,
    label: item.label,
    subtitle: item.subtitle,
    doctorSr: item.doctorSr,
    urgentFollowup: {
      probability: urgentAns.noul,
      confidence: urgentAns.confidence,
      isUrgent: urgentAns.noul >= 0.55,
    },
    actionCategory: {
      choice: normalizeCategory(catAns.choice),
      confidence: catAns.confidence,
      probabilities: catAns.probabilities ?? {},
    },
    priorityScore: {
      score: scoreAns.score,
      maxScore,
      normalized: maxScore > 0 ? scoreAns.score / maxScore : 0,
      topLevelLabel,
      confidence: scoreAns.confidence,
      probabilities: scoreAns.probabilities ?? {},
    },
  };
}

export async function scoreCallItemsWithDecision2(
  items: DecisionCandidateInput[]
): Promise<{
  results: ScoredDecisionItem[];
  model: string;
}> {
  if (items.length === 0) {
    const err = new Error('Provide at least one doctor record or field note to score.') as GeminiApiError;
    err.status = 400;
    throw err;
  }

  const decisionsAi = getDecisionsClient();
  const capped = items.slice(0, 12);
  const results: ScoredDecisionItem[] = [];

  // Process in small parallel batches of 4 to stay fast and avoid bursting rate limits
  const CONCURRENCY = 4;
  for (let i = 0; i < capped.length; i += CONCURRENCY) {
    const chunk = capped.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(chunk.map((item) => evaluateOneItem(decisionsAi, item)));
    results.push(...settled);
  }

  // Sort highest priority score first, breaking ties by urgent follow-up probability
  results.sort((a, b) => {
    const scoreDiff = b.priorityScore.score - a.priorityScore.score;
    if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
    return b.urgentFollowup.probability - a.urgentFollowup.probability;
  });

  return {
    results,
    model: 'gemini-decision-2',
  };
}
