export type Language = "en" | "ko";
export const languageKey = "restudy.language.v1";
export function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(languageKey);
    if (saved === "ko" || saved === "en") return saved;
  } catch {
    /* Storage may be disabled. */
  }
  return typeof navigator !== "undefined" &&
    navigator.language.toLowerCase().startsWith("ko")
    ? "ko"
    : "en";
}
export function rememberLanguage(language: Language) {
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    /* Still works for this session. */
  }
}
const en = {
  local: "Local workspace",
  cloud: "Sign in to cloud",
  title: "Study from your own PDFs.",
  intro: "Read, extract text, and organize your mistakes without an account.",
  privacy:
    "Your PDFs and notes stay in this browser. Clearing site data deletes them. Cloud and local workspaces are separate.",
  materials: "Materials",
  reviews: "Review notes",
  upload: "Add PDF",
  empty: "Add a PDF to begin learning.",
  limit: "PDF only · up to 50 MB and 500 pages",
  loading: "Opening workspace…",
  saving: "Saving PDF…",
  readError:
    "Could not open or save this PDF. Check its format and available browser storage.",
  dbError: "Browser storage is unavailable. Allow site storage and try again.",
  openError: "Could not open or render this page.",
  removeError: "Could not save the change.",
  remove: "Delete",
  confirmMaterial:
    "Delete this PDF and all of its review notes from this browser?",
  confirmReview: "Delete this review note?",
  page: "Page",
  prev: "Previous",
  next: "Next",
  preview: "PDF page preview",
  rendering: "Rendering page…",
  extract: "Extract text / OCR",
  extracting: "Extracting text locally…",
  extractError: "Text extraction failed. Try again or add a note manually.",
  extracted: "Extracted text",
  noText: "No readable text was found.",
  candidates: "Detected question candidates",
  candidateHint:
    "Automatic detection can be inaccurate. Verify the result using the original PDF.",
  addCandidate: "Use in note",
  newReview: "Add a review note",
  question: "Question or mistake",
  answer: "Answer / explanation (optional)",
  save: "Save note",
  noteError: "Could not save the note.",
  noReviews: "No review notes yet. Add one from a PDF.",
  pending: "To review",
  done: "Reviewed",
  mark: "Mark reviewed",
  undo: "Review again",
  reveal: "Show answer",
  hide: "Hide answer",
  source: "Open source page",
  noAnswer: "No answer recorded.",
  all: "All notes",
  export: "Export notes (JSON)",
  github: "Source code",
  language: "Language",
  back: "Back to local workspace",
  loginNotice:
    "Cloud sign-in is for existing accounts. The cloud workspace is currently available in Korean.",
  oversized: "Choose a PDF no larger than 50 MB.",
  tooManyPages: "The PDF exceeds 500 pages.",
  selectPdf: "Select a material to open its pages.",
  search: "Search review notes",
  unavailable: "Cloud connection is not configured.",
};
const ko: Record<keyof typeof en, string> = {
  local: "로컬 학습 공간",
  cloud: "클라우드 로그인",
  title: "나만의 PDF로 공부하세요.",
  intro: "계정 없이 PDF를 읽고, 글자를 추출하고, 오답을 정리하세요.",
  privacy:
    "PDF와 학습 기록은 이 브라우저에만 저장됩니다. 사이트 데이터를 지우면 함께 삭제됩니다. 클라우드와 로컬 학습 공간은 별개입니다.",
  materials: "내 자료",
  reviews: "오답 노트",
  upload: "PDF 추가",
  empty: "PDF를 추가하여 학습을 시작하세요.",
  limit: "PDF만 지원 · 최대 50MB 및 500쪽",
  loading: "학습 공간을 여는 중…",
  saving: "PDF 저장 중…",
  readError:
    "PDF를 열거나 저장하지 못했습니다. 파일 형식과 저장 공간을 확인해 주세요.",
  dbError:
    "브라우저 저장 공간을 사용할 수 없습니다. 사이트 저장을 허용해 주세요.",
  openError: "이 페이지를 열거나 표시하지 못했습니다.",
  removeError: "변경사항을 저장하지 못했습니다.",
  remove: "삭제",
  confirmMaterial: "이 PDF와 관련 오답 기록을 이 브라우저에서 삭제할까요?",
  confirmReview: "이 오답 기록을 삭제할까요?",
  page: "페이지",
  prev: "이전",
  next: "다음",
  preview: "PDF 페이지 미리보기",
  rendering: "페이지 표시 중…",
  extract: "텍스트 추출 / OCR",
  extracting: "기기에서 글자를 추출하는 중…",
  extractError:
    "텍스트 추출에 실패했습니다. 다시 시도하거나 직접 노트를 추가하세요.",
  extracted: "추출된 텍스트",
  noText: "읽을 수 있는 텍스트가 없습니다.",
  candidates: "인식된 문항 후보",
  candidateHint: "자동 인식은 부정확할 수 있으므로 원본 PDF에서 확인하세요.",
  addCandidate: "노트에 사용",
  newReview: "오답 기록 추가",
  question: "문제 또는 오답 내용",
  answer: "정답 / 해설 (선택)",
  save: "기록 저장",
  noteError: "기록을 저장하지 못했습니다.",
  noReviews: "오답 기록이 없습니다. PDF에서 추가하세요.",
  pending: "복습할 문제",
  done: "복습 완료",
  mark: "복습 완료 표시",
  undo: "다시 복습하기",
  reveal: "정답 보기",
  hide: "정답 숨기기",
  source: "원본 페이지 열기",
  noAnswer: "정답이 기록되지 않았습니다.",
  all: "전체 기록",
  export: "오답 기록 내보내기 (JSON)",
  github: "소스 코드",
  language: "언어",
  back: "로컬 학습 공간으로 돌아가기",
  loginNotice:
    "기존 계정용 로그인입니다. 클라우드 학습 공간은 현재 한국어로 제공됩니다.",
  oversized: "50MB 이하의 PDF를 선택하세요.",
  tooManyPages: "PDF가 500쪽을 초과합니다.",
  selectPdf: "자료를 선택하면 페이지를 열 수 있습니다.",
  search: "오답 기록 검색",
  unavailable: "클라우드 연결이 설정되지 않았습니다.",
};
export const messages = { en, ko };
