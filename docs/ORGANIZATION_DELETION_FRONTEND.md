# Frontend Integration Guide for Organization Deletion

## Overview

This guide shows how to integrate the organization deletion feature into your frontend application, including pre-deletion checks, user confirmation, and proper error handling.

## API Client Functions

### 1. Check Deletion Status

```typescript
// lib/api/organizations.ts

export interface DeletionSummary {
  members: number;
  invitations: number;
  branches: number;
  boards: number;
  tasks: number;
  workspaces: number;
  affectedUsers: number;
}

export interface DeletionCheckResponse {
  ok: boolean;
  canDelete: boolean;
  organizationName: string;
  summary: DeletionSummary;
  warnings: string[];
  errors?: string[];
}

export async function checkOrganizationDeletion(
  orgId: string
): Promise<DeletionCheckResponse> {
  const response = await fetch(`/api/organizations/${orgId}/deletion-check`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to check deletion status');
  }

  return response.json();
}

export async function deleteOrganization(orgId: string) {
  const response = await fetch(`/api/organizations/${orgId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to delete organization');
  }

  return response.json();
}
```

## React Component Example

### Delete Organization Dialog

```tsx
// components/DeleteOrganizationDialog.tsx

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { checkOrganizationDeletion, deleteOrganization } from '@/lib/api/organizations';
import type { DeletionCheckResponse } from '@/lib/api/organizations';

interface DeleteOrganizationDialogProps {
  orgId: string;
  orgName: string;
  isOpen: boolean;
  onClose: () => void;
}

export function DeleteOrganizationDialog({
  orgId,
  orgName,
  isOpen,
  onClose,
}: DeleteOrganizationDialogProps) {
  const router = useRouter();
  const [step, setStep] = useState<'check' | 'confirm' | 'deleting'>('check');
  const [deletionInfo, setDeletionInfo] = useState<DeletionCheckResponse | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Step 1: Check deletion status
  const handleCheckDeletion = async () => {
    try {
      setError(null);
      const info = await checkOrganizationDeletion(orgId);
      
      if (!info.canDelete) {
        setError(info.errors?.[0] || 'Cannot delete organization');
        return;
      }

      setDeletionInfo(info);
      setStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check deletion status');
    }
  };

  // Step 2: Perform deletion
  const handleDelete = async () => {
    if (confirmText !== orgName) {
      setError('Organization name does not match');
      return;
    }

    try {
      setError(null);
      setStep('deleting');
      
      await deleteOrganization(orgId);
      
      // Redirect to personal workspace
      router.push('/dashboard');
      router.refresh();
      
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete organization');
      setStep('confirm');
    }
  };

  const handleClose = () => {
    setStep('check');
    setDeletionInfo(null);
    setConfirmText('');
    setError(null);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Delete Organization</DialogTitle>
          <DialogDescription>
            This action cannot be undone. All data will be permanently deleted.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {step === 'check' && (
          <div className="space-y-4">
            <p>
              Are you sure you want to delete <strong>{orgName}</strong>?
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleCheckDeletion}>
                Continue
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'confirm' && deletionInfo && (
          <div className="space-y-4">
            <div className="rounded-lg bg-yellow-50 p-4 dark:bg-yellow-900/20">
              <h4 className="font-semibold text-yellow-800 dark:text-yellow-200 mb-2">
                Warning: This will delete:
              </h4>
              <ul className="space-y-1 text-sm text-yellow-700 dark:text-yellow-300">
                {deletionInfo.summary.members > 0 && (
                  <li>• {deletionInfo.summary.members} members</li>
                )}
                {deletionInfo.summary.boards > 0 && (
                  <li>• {deletionInfo.summary.boards} boards</li>
                )}
                {deletionInfo.summary.tasks > 0 && (
                  <li>• {deletionInfo.summary.tasks} tasks</li>
                )}
                {deletionInfo.summary.branches > 0 && (
                  <li>• {deletionInfo.summary.branches} branches</li>
                )}
                {deletionInfo.summary.invitations > 0 && (
                  <li>• {deletionInfo.summary.invitations} pending invitations</li>
                )}
              </ul>
            </div>

            {deletionInfo.warnings.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-sm">Additional warnings:</h4>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {deletionInfo.warnings.map((warning, i) => (
                    <li key={i}>• {warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">
                Type <strong>{orgName}</strong> to confirm:
              </label>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={orgName}
                autoComplete="off"
              />
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={confirmText !== orgName}
              >
                Delete Organization
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'deleting' && (
          <div className="flex items-center justify-center py-8">
            <div className="text-center space-y-2">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
              <p className="text-sm text-muted-foreground">
                Deleting organization...
              </p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

## Usage in Settings Page

```tsx
// app/organizations/[orgId]/settings/page.tsx

'use client';

import { useState } from 'react';
import { DeleteOrganizationDialog } from '@/components/DeleteOrganizationDialog';
import { Button } from '@/components/ui/button';

export default function OrganizationSettingsPage({
  params,
}: {
  params: { orgId: string };
}) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  
  // Fetch organization data
  const organization = useOrganization(params.orgId);
  const isOwner = organization?.role === 'owner';

  return (
    <div className="space-y-6">
      {/* Other settings */}
      
      {isOwner && (
        <div className="border-t pt-6">
          <h3 className="text-lg font-semibold text-red-600">Danger Zone</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Permanently delete this organization and all its data.
          </p>
          <Button
            variant="destructive"
            onClick={() => setShowDeleteDialog(true)}
            className="mt-4"
          >
            Delete Organization
          </Button>
        </div>
      )}

      <DeleteOrganizationDialog
        orgId={params.orgId}
        orgName={organization?.name || ''}
        isOpen={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
      />
    </div>
  );
}
```

## Best Practices

### 1. Always Check Before Deleting

```typescript
// ❌ Bad: Delete without checking
await deleteOrganization(orgId);

// ✅ Good: Check first, then delete
const info = await checkOrganizationDeletion(orgId);
if (info.canDelete) {
  await deleteOrganization(orgId);
}
```

### 2. Show Clear Warnings

```typescript
// Display all warnings to the user
{deletionInfo.warnings.map((warning) => (
  <Alert key={warning}>
    <AlertDescription>{warning}</AlertDescription>
  </Alert>
))}
```

### 3. Require Explicit Confirmation

```typescript
// Require user to type organization name
<Input
  value={confirmText}
  onChange={(e) => setConfirmText(e.target.value)}
  placeholder="Type organization name to confirm"
/>
<Button disabled={confirmText !== orgName}>
  Delete
</Button>
```

### 4. Handle Errors Gracefully

```typescript
try {
  await deleteOrganization(orgId);
} catch (error) {
  if (error.message.includes('owner')) {
    setError('Only the owner can delete this organization');
  } else if (error.message.includes('not found')) {
    setError('Organization not found');
  } else {
    setError('Failed to delete organization. Please try again.');
  }
}
```

### 5. Redirect After Deletion

```typescript
// After successful deletion, redirect to personal workspace
await deleteOrganization(orgId);
router.push('/dashboard');
router.refresh(); // Refresh to update UI
```

## Error Handling

### Common Errors

| Error Message | Cause | Solution |
|--------------|-------|----------|
| "Unauthorized" | User not logged in | Redirect to login |
| "Only the organization owner can delete" | User is not owner | Show error, disable delete button |
| "Organization not found" | Invalid org ID | Redirect to dashboard |
| "Failed to delete organization" | Server error | Show error, allow retry |

### Example Error Handler

```typescript
function handleDeletionError(error: Error) {
  if (error.message.includes('Unauthorized')) {
    router.push('/login');
  } else if (error.message.includes('owner')) {
    toast.error('Only the organization owner can delete this organization');
  } else if (error.message.includes('not found')) {
    toast.error('Organization not found');
    router.push('/dashboard');
  } else {
    toast.error('Failed to delete organization. Please try again.');
  }
}
```

## Testing

### Unit Tests

```typescript
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DeleteOrganizationDialog } from '@/components/DeleteOrganizationDialog';

describe('DeleteOrganizationDialog', () => {
  it('should require confirmation text to match', async () => {
    render(
      <DeleteOrganizationDialog
        orgId="test-org"
        orgName="Test Org"
        isOpen={true}
        onClose={() => {}}
      />
    );

    const input = screen.getByPlaceholderText('Test Org');
    const deleteButton = screen.getByText('Delete Organization');

    expect(deleteButton).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Test Org' } });

    expect(deleteButton).not.toBeDisabled();
  });
});
```

## Accessibility

- Use proper ARIA labels for dialog
- Ensure keyboard navigation works
- Provide clear focus indicators
- Use semantic HTML elements
- Include screen reader announcements for loading states

```tsx
<Dialog aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-description">
  <DialogTitle id="delete-dialog-title">Delete Organization</DialogTitle>
  <DialogDescription id="delete-dialog-description">
    This action cannot be undone.
  </DialogDescription>
</Dialog>
```

