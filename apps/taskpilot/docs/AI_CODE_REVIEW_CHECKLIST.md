# AI Agent Code Review Checklist

Use this checklist before submitting any code changes to TaskPilot.

---

## 🔒 Security & Multi-Tenancy (CRITICAL)

### Authentication
- [ ] API route calls `getServerUser()` at the start
- [ ] Returns 401 if user is null
- [ ] User ID is used for authorization checks

### Workspace Isolation
- [ ] All queries include `workspaceId` filter
- [ ] Workspace context obtained via `getUserContext()`
- [ ] No cross-workspace data leakage possible
- [ ] New tables have `workspaceId` column and index

### Authorization
- [ ] User permissions checked (owner/admin/member/viewer)
- [ ] Role-based access control implemented where needed
- [ ] Returns 403 for insufficient permissions

---

## ✅ Input Validation

### Zod Schemas
- [ ] Zod schema defined for all external input
- [ ] Schema includes appropriate constraints (min/max, format, etc.)
- [ ] Validation errors return helpful messages
- [ ] Schema uses reusable validators from `src/lib/validations/common.ts` (if available)

### Request Parsing
- [ ] JSON parsing wrapped in try-catch
- [ ] Returns 400 for invalid JSON
- [ ] Query parameters validated with Zod
- [ ] Path parameters validated with Zod

---

## 🎯 Type Safety

### TypeScript
- [ ] All functions have explicit return types
- [ ] No use of `any` type (use `unknown` with type guards)
- [ ] No TypeScript errors: `npm run typecheck` passes
- [ ] Proper null/undefined handling

### Type Imports
- [ ] Database types imported from `src/db/schema.ts`
- [ ] API types imported from `src/types/index.ts` (if available)
- [ ] Shared types properly exported and imported

---

## 📝 API Response Format

### Success Responses
- [ ] Returns `{ ok: true, ... }` format
- [ ] Includes relevant data fields
- [ ] Uses appropriate HTTP status code (200, 201)

### Error Responses
- [ ] Returns `{ ok: false, error: string }` format
- [ ] Error message is human-readable
- [ ] Uses appropriate HTTP status code (400, 401, 403, 404, 500)
- [ ] Errors logged with `console.error()`

---

## 🗄️ Database Operations

### Queries
- [ ] Uses Drizzle ORM (not raw SQL)
- [ ] Includes workspace filter: `eq(table.workspaceId, workspaceId)`
- [ ] Uses proper indexes for performance
- [ ] Handles empty results gracefully

### Mutations
- [ ] Insert operations include `workspaceId`
- [ ] Update operations validate workspace ownership
- [ ] Delete operations validate workspace ownership
- [ ] Uses transactions for multi-step operations

### Schema Changes
- [ ] Updated `src/db/schema.ts`
- [ ] Migration generated: `npm run drizzle:generate`
- [ ] RLS policies updated if needed
- [ ] Indexes added for foreign keys and common queries

---

## 🧪 Testing

### Test Coverage
- [ ] Unit tests added for new business logic
- [ ] API endpoint tests cover success cases
- [ ] API endpoint tests cover error cases
- [ ] Edge cases tested (null, empty, invalid input)

### Test Execution
- [ ] All tests pass: `npm test`
- [ ] No test warnings or errors
- [ ] Coverage meets minimum requirements (80%+)

---

## 📚 Code Quality

### Linting & Formatting
- [ ] ESLint passes: `npm run lint`
- [ ] Code follows existing patterns
- [ ] No console.log statements (use console.error for errors)

### Documentation
- [ ] JSDoc comments for public functions
- [ ] Complex logic has inline comments
- [ ] README updated if new features added
- [ ] API endpoints documented with examples

### Code Organization
- [ ] Files in correct directories
- [ ] Imports organized (external, then internal)
- [ ] No circular dependencies
- [ ] Follows naming conventions

---

## 🎨 UI Components (if applicable)

### React Components
- [ ] Client components have `"use client"` directive
- [ ] Server components don't import client-only code
- [ ] Props properly typed with TypeScript
- [ ] No direct database imports in client components

### Styling
- [ ] Uses Tailwind CSS classes
- [ ] Follows existing design patterns
- [ ] Responsive design considered
- [ ] Accessibility attributes added (aria-labels, etc.)

---

## 🔄 Multi-Tenancy Specific

### Workspace Context
- [ ] Workspace ID extracted from context, not user input
- [ ] Workspace access validated before operations
- [ ] Workspace switching handled correctly
- [ ] No hardcoded workspace IDs

### Organization Features
- [ ] Organization membership checked
- [ ] Branch assignments validated (if applicable)
- [ ] Invitation flow follows spec
- [ ] Role hierarchy respected

---

## 📋 Pre-Submission Checklist

### Build & Compile
- [ ] TypeScript compiles: `npm run typecheck`
- [ ] Build succeeds: `npm run build`
- [ ] No build warnings

### Testing
- [ ] All tests pass: `npm test`
- [ ] Manual testing completed
- [ ] Edge cases verified

### Code Review
- [ ] Code follows existing patterns
- [ ] No security vulnerabilities
- [ ] Performance considerations addressed
- [ ] Breaking changes documented

### Documentation
- [ ] Code comments added where needed
- [ ] API changes documented
- [ ] Migration guide provided (if breaking changes)

---

## 🚨 Common Mistakes to Avoid

### Security
- ❌ Missing authentication check
- ❌ Missing workspace filter in queries
- ❌ Trusting user input without validation
- ❌ Exposing sensitive data in responses

### Type Safety
- ❌ Using `any` type
- ❌ Missing return types
- ❌ Ignoring TypeScript errors
- ❌ Not handling null/undefined

### API Design
- ❌ Inconsistent response format
- ❌ Wrong HTTP status codes
- ❌ Missing error handling
- ❌ Not logging errors

### Database
- ❌ Missing workspace isolation
- ❌ N+1 query problems
- ❌ Missing indexes
- ❌ Not using transactions

---

## ✅ Final Verification

Before submitting, run these commands:

```bash
# Type checking
npm run typecheck

# Linting
npm run lint

# Tests
npm test

# Build
npm run build
```

All should pass with no errors.

---

## 📖 Additional Resources

- [AI Quick Reference](./AI_QUICK_REFERENCE.md)
- [AI Agent Guidelines](./AI_AGENT_GUIDELINES.md)
- [Multi-Tenancy Spec](./MULTI_TENANCY_SPEC.md)
- [Technical Overview](./TECHNICAL_OVERVIEW.md)

---

**Remember:** When in doubt, follow the patterns in existing code!
