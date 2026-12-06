---
name: react-frontend-patterns
description: Use when building or refactoring React and TypeScript frontend components, hooks, routes, or shared UI in this Vite application.
---

# React Frontend Patterns

Keep frontend changes focused, composable, and consistent with the existing React 19 and TypeScript codebase.

## Use This Skill For

- Creating or refactoring pages and reusable components
- Designing hooks for browser-only file workflows
- Adding React Router routes
- Managing loading, error, and success states
- Improving component accessibility and keyboard behavior

## Project Patterns

- Use functional components and hooks.
- Keep tool pages in `frontend/src/pages/`.
- Reuse `ToolPageTemplate`, `FileUploadArea`, and `useFileUpload` for local file selection.
- Keep shared UI in `frontend/src/components/` and shared behavior in `frontend/src/hooks/` or `frontend/src/utils/`.
- Use TypeScript interfaces for component props and avoid `any`.
- Keep browser file processing in memory; use `Blob`, `File`, object URLs, and client-side libraries.
- Revoke object URLs when they are no longer needed.
- Surface failures with the existing toast utilities and preserve loading state cleanup with `try`/`catch`/`finally`.

## Browser-Only Processing (Required)

- Every file tool must process files entirely in the user's browser.
- Never upload user files or file contents to a server, backend endpoint, or external API.
- Do not add server-side file processing; use client-side libraries and browser APIs instead.
- Describe tools as browser-based and requiring no file upload only when their implementation meets these requirements.

## Validation

Run the smallest relevant frontend checks from `frontend/`:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

Do not add backend endpoints, Flask code, server-side processing, persistence, or infrastructure changes for frontend tools.
