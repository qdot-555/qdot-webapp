# Testing Guide

TaskPilot employs a comprehensive test strategy covering unit tests, integration tests, and end-to-end (E2E) browser automation.

## Test Stack

- **Unit & Integration**: [Vitest](https://vitest.dev/) with [React Testing Library](https://testing-library.com/) and `@testing-library/jest-dom`.
- **API Mocking**: [MSW (Mock Service Worker)](https://mswjs.io/) for intercepting network requests in unit and component tests.
- **End-to-End (E2E)**: [Playwright](https://playwright.dev/) for cross-browser testing across Chromium, Firefox, and WebKit.

---

## Running Tests

### Unit & Component Tests

From the monorepo root:

```bash
# Run tests in watch mode
yarn workspace taskpilot test

# Run tests once with coverage report
yarn workspace taskpilot test --run --coverage
```

### End-to-End Tests

```bash
# Run Playwright tests headlessly
yarn workspace taskpilot exec playwright test

# Run Playwright with interactive UI mode
yarn workspace taskpilot exec playwright test --ui

# View latest HTML test report
yarn workspace taskpilot exec playwright show-report
```

---

## Writing Tests

### Unit Test Example (`tests/components/TaskCard.test.tsx`)

```typescript
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { TaskCard } from '@/components/board/TaskCard'

describe('TaskCard', () => {
  it('renders task title, priority, and due date', () => {
    const mockTask = {
      id: 'task-1',
      title: 'Prepare GST Return',
      priority: 'high',
      dueDate: '2026-09-30',
      assignees: [],
    }

    render(<TaskCard task={mockTask} />)

    expect(screen.getByText('Prepare GST Return')).toBeInTheDocument()
    expect(screen.getByText('high')).toBeInTheDocument()
  })
})
```

---

## Continuous Integration (CI)

On every pull request, the test workflow executes:
1. `yarn typecheck` (TypeScript strict check)
2. `yarn lint` (ESLint 9 check)
3. `yarn test --run` (Vitest test suite)
4. `yarn build` (Production build verification)
