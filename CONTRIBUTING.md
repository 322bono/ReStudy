# Contributing to RE:STUDY

English and Korean reports are welcome. 한국어로도 편하게 작성해 주세요.

1. Try the [local workspace](https://322bono.github.io/ReStudy/) in a fresh browser profile. Never clear your regular profile to reproduce an issue. Clearing site data removes PDFs and notes.
2. [Search existing issues](https://github.com/322bono/ReStudy/issues) and describe the smallest example that fails. For layout errors, include invented lines with their positions and expected question numbers.
3. Fork the repository, branch from main and use Node 22.12+ with npm. Run `npm ci`, then `npm run build` to prepare the local assets. Use `npm run dev` for live changes.
4. Add a regression test in tests/ and run `npm test`, `npm run typecheck`, `npm test --prefix packages/question-layout` and `npm run build`. Keep changes focused. Describe what you checked and what remains untested in the pull request.

For interface changes, check Korean and English on a phone and desktop. Keep guest data local. Do not seed real accounts or commit keys, exports, school materials or identifiable screenshots. Report sensitive problems privately through GitHub private vulnerability reporting if enabled.

개인정보, 실제 시험지, 학습 기록, 인증 정보는 첨부하지 마세요. 직접 만든 예시로 재현 과정과 예상 결과를 적어 주세요. 번역 수정은 src/features/guest/locale.ts에서 두 언어를 함께 확인해 주세요.
