import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';
import type { ExamResult } from '../types/platform';

export async function exportResultsToExcel(results: ExamResult[], fileName = 'hamkor-test-results.xlsx') {
  const headerRow = [
    { value: '#', fontWeight: 'bold' as const },
    { value: 'Student', fontWeight: 'bold' as const },
    { value: 'Groups', fontWeight: 'bold' as const },
    { value: 'Subject', fontWeight: 'bold' as const },
    { value: 'Test', fontWeight: 'bold' as const },
    { value: 'Score', fontWeight: 'bold' as const },
    { value: 'MaxScore', fontWeight: 'bold' as const },
    { value: 'Percentage', fontWeight: 'bold' as const },
    { value: 'Correct', fontWeight: 'bold' as const },
    { value: 'Incorrect', fontWeight: 'bold' as const },
    { value: 'PendingManual', fontWeight: 'bold' as const },
    { value: 'Status', fontWeight: 'bold' as const },
    { value: 'GradedAt', fontWeight: 'bold' as const },
  ];

  const dataRows = results.map((r, idx) => [
    { type: Number, value: idx + 1 },
    { type: String, value: r.studentName || r.studentId },
    { type: String, value: (r.groupNames || []).join(', ') || '-' },
    { type: String, value: r.subjectName || '-' },
    { type: String, value: r.testTitle || r.testId },
    { type: Number, value: Number(r.totalPoints) || 0 },
    { type: Number, value: Number(r.maxPoints) || 0 },
    { type: String, value: `${r.percentage}%` },
    { type: Number, value: Number(r.correctCount) || 0 },
    { type: Number, value: Number(r.incorrectCount) || 0 },
    { type: Number, value: Number(r.pendingManualCount) || 0 },
    { type: String, value: r.pendingManualCount > 0 ? 'Pending Review' : r.passed ? 'Passed' : 'Failed' },
    { type: String, value: new Date(r.gradedAt).toLocaleString() },
  ]);

  const sheetData: SheetData = [headerRow, ...dataRows];
  await writeXlsxFile(sheetData, { sheet: 'Results' }).toFile(fileName);
}
