import type {
  ExamAnswerInput,
  ExamResult,
  GradedAnswerDetail,
  Question,
  Test,
} from '../src/types/platform.ts';
import { newId, type DatabaseState, type StoredSession } from './store.ts';

export function stripQuestionsForStudent(questions: Question[], shuffleOptions: boolean): Question[] {
  return questions.map((q) => {
    let opts = q.options.map((o) => ({
      id: o.id,
      label: o.label,
      // For matching questions, keep right-hand pool detached cleanly; never send isCorrect!
      orderIndex: o.orderIndex,
    }));

    if (shuffleOptions && opts.length > 1 && q.questionType !== 'true_false') {
      opts = [...opts].sort(() => Math.random() - 0.5);
    }

    // For matching, also expose the shuffled right-side target choices in correctPayload-free form
    const matchingTargets =
      q.questionType === 'matching'
        ? [...q.options.map((o) => o.pairLabel || '').filter(Boolean)].sort(() => Math.random() - 0.5)
        : undefined;

    return {
      id: q.id,
      organizationId: q.organizationId,
      testId: q.testId,
      inQuestionBank: q.inQuestionBank,
      subjectId: q.subjectId,
      questionType: q.questionType,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      audioUrl: q.audioUrl,
      points: q.points,
      orderIndex: q.orderIndex,
      options: opts,
      // Only expose safe non-answer metadata for blanks count or matching targets
      correctPayload:
        q.questionType === 'matching'
          ? { matchingPairs: matchingTargets?.map((t, idx) => ({ leftId: `pool-${idx}`, rightLabel: t })) }
          : q.questionType === 'fill_blanks'
          ? { blanks: (q.correctPayload?.blanks || []).map(() => '') }
          : undefined,
      createdAt: q.createdAt,
    };
  });
}

function normalizeStr(s: string | undefined): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function gradeSessionOnServer(
  db: DatabaseState,
  session: StoredSession,
  test: Test,
  forceExpired = false
): ExamResult {
  const existingResult = db.results.find((r) => r.sessionId === session.id);
  if (existingResult && session.status !== 'in_progress') {
    return existingResult;
  }

  const testQuestions = session.questionOrder
    .map((qId) => db.questions.find((q) => q.id === qId))
    .filter((q): q is Question => Boolean(q));

  let totalPoints = 0;
  let maxPoints = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let pendingManualCount = 0;

  const details: GradedAnswerDetail[] = [];

  for (const q of testQuestions) {
    const qPoints = Number(q.points) || 1;
    maxPoints += qPoints;
    const response: ExamAnswerInput = session.answers[q.id] || {};
    const manualOverride = session.manualGrades?.[q.id];

    let isCorrect: boolean | null = false;
    let pointsAwarded = 0;
    let needsManualReview = false;
    let correctSummary = '';

    if (manualOverride) {
      pointsAwarded = Math.max(0, Math.min(qPoints, Number(manualOverride.pointsAwarded) || 0));
      isCorrect = manualOverride.isCorrect;
      needsManualReview = false;
    } else {
      switch (q.questionType) {
        case 'single_choice':
        case 'image_question':
        case 'audio_question':
        case 'listening': {
          if (q.options.length > 0) {
            const correctOpt = q.options.find((o) => o.isCorrect);
            correctSummary = correctOpt?.label || '';
            const chosen = response.selectedOptionIds?.[0];
            isCorrect = Boolean(correctOpt && chosen === correctOpt.id);
            pointsAwarded = isCorrect ? qPoints : 0;
          } else {
            const accepted = (q.correctPayload?.acceptedText || []).map(normalizeStr).filter(Boolean);
            correctSummary = (q.correctPayload?.acceptedText || []).join(', ');
            if (accepted.length === 0) {
              needsManualReview = true;
              isCorrect = null;
            } else {
              isCorrect = accepted.includes(normalizeStr(response.text));
              pointsAwarded = isCorrect ? qPoints : 0;
            }
          }
          break;
        }
        case 'multiple_choice': {
          const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
          correctSummary = q.options
            .filter((o) => o.isCorrect)
            .map((o) => o.label)
            .join(', ');
          const chosenIds = [...new Set(response.selectedOptionIds || [])].sort();
          isCorrect =
            correctIds.length > 0 &&
            correctIds.length === chosenIds.length &&
            correctIds.every((id, idx) => id === chosenIds[idx]);
          pointsAwarded = isCorrect ? qPoints : 0;
          break;
        }
        case 'true_false': {
          const expected = Boolean(q.correctPayload?.trueFalse);
          correctSummary = expected ? 'Верно / True' : 'Неверно / False';
          isCorrect = typeof response.trueFalse === 'boolean' && response.trueFalse === expected;
          pointsAwarded = isCorrect ? qPoints : 0;
          break;
        }
        case 'text_answer': {
          const accepted = (q.correctPayload?.acceptedText || []).map(normalizeStr).filter(Boolean);
          correctSummary = (q.correctPayload?.acceptedText || []).join(', ');
          if (accepted.length === 0) {
            needsManualReview = true;
            isCorrect = null;
            pointsAwarded = 0;
          } else {
            isCorrect = accepted.includes(normalizeStr(response.text));
            pointsAwarded = isCorrect ? qPoints : 0;
          }
          break;
        }
        case 'matching': {
          const pairs = q.options.map((o) => ({ leftId: o.id, rightLabel: o.pairLabel || '' }));
          correctSummary = q.options.map((o) => `${o.label} -> ${o.pairLabel || ''}`).join('; ');
          const map = response.matchingMap || {};
          if (pairs.length > 0) {
            let matched = 0;
            for (const p of pairs) {
              if (normalizeStr(map[p.leftId]) === normalizeStr(p.rightLabel)) {
                matched++;
              }
            }
            isCorrect = matched === pairs.length;
            pointsAwarded = Number(((matched / pairs.length) * qPoints).toFixed(2));
          }
          break;
        }
        case 'fill_blanks': {
          const expectedBlanks = q.correctPayload?.blanks || [];
          correctSummary = expectedBlanks.join(' | ');
          const provided = response.blanks || [];
          if (expectedBlanks.length > 0) {
            let matched = 0;
            for (let i = 0; i < expectedBlanks.length; i++) {
              if (normalizeStr(provided[i]) === normalizeStr(expectedBlanks[i])) {
                matched++;
              }
            }
            isCorrect = matched === expectedBlanks.length;
            pointsAwarded = Number(((matched / expectedBlanks.length) * qPoints).toFixed(2));
          }
          break;
        }
        case 'ordering': {
          const expectedIds =
            q.correctPayload?.orderingIds && q.correctPayload.orderingIds.length > 0
              ? q.correctPayload.orderingIds
              : [...q.options].sort((a, b) => a.orderIndex - b.orderIndex).map((o) => o.id);
          correctSummary = expectedIds
            .map((id) => q.options.find((o) => o.id === id)?.label || '')
            .filter(Boolean)
            .join(' -> ');
          const provided = response.orderingIds || [];
          isCorrect =
            expectedIds.length > 0 &&
            expectedIds.length === provided.length &&
            expectedIds.every((id, idx) => id === provided[idx]);
          pointsAwarded = isCorrect ? qPoints : 0;
          break;
        }
      }
    }

    totalPoints += pointsAwarded;
    if (needsManualReview) {
      pendingManualCount++;
    } else if (isCorrect) {
      correctCount++;
    } else {
      incorrectCount++;
    }

    details.push({
      questionId: q.id,
      prompt: q.prompt,
      questionType: q.questionType,
      points: qPoints,
      pointsAwarded,
      isCorrect,
      needsManualReview,
      responsePayload: response,
      correctSummary,
      explanation: q.explanation,
      teacherFeedback: manualOverride?.teacherFeedback,
    });
  }

  const percentage = maxPoints > 0 ? Number(((totalPoints / maxPoints) * 100).toFixed(2)) : 0;
  const passed = percentage >= (test.passingScore || 60);

  session.status = forceExpired ? 'expired' : 'submitted';
  if (!session.submittedAt) {
    session.submittedAt = new Date().toISOString();
  }

  const newResult: ExamResult = {
    id: existingResult?.id || newId('res'),
    organizationId: session.organizationId,
    sessionId: session.id,
    testId: session.testId,
    studentId: session.studentId,
    totalPoints: Number(totalPoints.toFixed(2)),
    maxPoints: Number(maxPoints.toFixed(2)),
    percentage,
    correctCount,
    incorrectCount,
    pendingManualCount,
    passed,
    gradedAt: new Date().toISOString(),
    details,
  };

  if (existingResult) {
    const idx = db.results.findIndex((r) => r.id === existingResult.id);
    if (idx !== -1) db.results[idx] = newResult;
  } else {
    db.results.unshift(newResult);
  }

  return newResult;
}
