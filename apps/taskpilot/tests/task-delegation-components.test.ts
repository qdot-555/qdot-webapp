// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaskDelegationManager } from "@/components/collaborators/TaskDelegationManager";
import { TaskCard } from "@/components/board/TaskCard";
import type { TaskDTO } from "@/components/board/board-types";

describe("Phase 4: Component Rendering & UI Verification", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // 1. PENDING INCOMING DELEGATION: Accept and Decline buttons visible
  // ==========================================================================
  it("renders Accept and Decline buttons for pending incoming delegation", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "DOWNSTREAM_DELEGATE",
        callerOrgId: "org-c",
        canDelegate: false,
        canTerminate: false,
        candidateOrgs: [],
        delegations: [
          {
            id: "del-bc-01",
            taskId: "task-01",
            parentDelegationId: "del-ab-01",
            delegatedByOrgId: "org-b",
            delegatedByOrgName: "Beta Solutions",
            delegatedToOrgId: "org-c",
            delegatedToOrgName: "Gamma Services",
            status: "pending",
            notes: "Review deliverables",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    // Wait for data to load
    await waitFor(() => {
      expect(screen.getByText("Beta Solutions")).toBeTruthy();
    });

    // Accept and Decline buttons must be visible
    expect(screen.getByRole("button", { name: /accept/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /decline/i })).toBeTruthy();
  });

  // ==========================================================================
  // 2. ACTIVE DELEGATION: Relationship indicator & downstream delegation controls
  // ==========================================================================
  it("renders active delegation indicator and downstream delegation controls", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "DIRECT_DELEGATE",
        callerOrgId: "org-b",
        canDelegate: true,
        canTerminate: false,
        candidateOrgs: [{ id: "org-c", name: "Gamma Services" }],
        delegations: [
          {
            id: "del-ab-01",
            taskId: "task-01",
            parentDelegationId: null,
            delegatedByOrgId: "org-a",
            delegatedByOrgName: "Acme Corp",
            delegatedToOrgId: "org-b",
            delegatedToOrgName: "Beta Solutions",
            status: "active",
            notes: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      // Collaboration header visible
      expect(screen.getByText("Collaboration")).toBeTruthy();
    });

    // Delegated by Acme Corp: a link to the collaboration view of that immediate neighbour
    expect(screen.getByText("Acme Corp")).toBeTruthy();
    expect(screen.getByRole("link", { name: /open collaboration with acme corp/i }).getAttribute("href")).toBe("/collaborations/org-a");

    // Inviting a new partner by email stays here because canDelegate = true; connected partners
    // are collaborated with through the Collaborate button (TaskCollaborations).
    expect(screen.getByRole("button", { name: /invite a new partner by email/i })).toBeTruthy();
  });

  // ==========================================================================
  // 3. REVOKE: Subtree confirmation warning visible
  // ==========================================================================
  it("displays revocation button and subtree consequence warning on revoke click", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "DIRECT_DELEGATE",
        callerOrgId: "org-b",
        canDelegate: true,
        canTerminate: false,
        candidateOrgs: [],
        delegations: [
          {
            id: "del-bc-01",
            taskId: "task-01",
            parentDelegationId: "del-ab-01",
            delegatedByOrgId: "org-b",
            delegatedByOrgName: "Beta Solutions",
            delegatedToOrgId: "org-c",
            delegatedToOrgName: "Gamma Services",
            status: "active",
            notes: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      expect(screen.getByText("Gamma Services")).toBeTruthy();
    });

    // Find and click Revoke (x) button for Gamma Services
    const revokeBtn = screen.getByRole("button", { name: /remove gamma services/i });
    expect(revokeBtn).toBeTruthy();
    fireEvent.click(revokeBtn);

    // Confirmation warning must be rendered in dialog
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Remove Collaborator/i })).toBeTruthy();
      expect(screen.getByText(/Are you sure you want to revoke access to this task for/i)).toBeTruthy();
    });
  });

  // ==========================================================================
  // 4. OWNER CONTROLS: Shows Add Collaborator button
  // ==========================================================================
  it("renders Add Collaborator button for owner organization", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "OWNER",
        callerOrgId: "org-a",
        canDelegate: true,
        canTerminate: true,
        candidateOrgs: [{ id: "org-b", name: "Beta Solutions" }],
        delegations: [
          {
            id: "del-ab-01",
            taskId: "task-01",
            parentDelegationId: null,
            delegatedByOrgId: "org-a",
            delegatedByOrgName: "Acme Corp",
            delegatedToOrgId: "org-b",
            delegatedToOrgName: "Beta Solutions",
            status: "active",
            notes: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      expect(screen.getByText("Collaboration")).toBeTruthy();
    });

    // Collaborator chip rendered, linking to that neighbour's collaboration view
    expect(screen.getByText("Beta Solutions")).toBeTruthy();
    expect(screen.getByRole("link", { name: /open collaboration with beta solutions/i }).getAttribute("href")).toBe("/collaborations/org-b");
    // Owner sees the invite-by-email button
    expect(screen.getByRole("button", { name: /invite a new partner by email/i })).toBeTruthy();
  });

  // ==========================================================================
  // 5. TASK CARD: Renders relationship-safe partner label and masks customer
  // ==========================================================================
  it("TaskCard renders relationship-safe delegation label without customer identity", () => {
    const taskWithoutCustomer: TaskDTO = {
      id: "task-01",
      title: "Core Infrastructure Migration",
      description: null,
      columnId: "col-1",
      position: 1,
      priority: "high",
      assignees: [],
      collaborators: [],
      customers: [], // Downstream masked customer
      dueDate: null,
      originalEstimateMinutes: null,
      remainingEstimateMinutes: null,
      loggedMinutes: 0,
      worklogCount: 0,
      conversationMessageCount: 0,
      isEscalated: false,
      isEscalationRecipient: false,
      escalationUrgency: null,
      escalationCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
      recurrenceType: null,
      recurrenceConfig: null,
      recurrenceTemplateId: null,
      delegatedFromTaskId: null,
      delegatedFromOrgId: null,
      isDelegated: true,
      delegationLabel: "Delegated by Beta Solutions",
    };

    render(createElement(TaskCard, { task: taskWithoutCustomer }));

    // Must render the relationship-safe partner label
    expect(screen.getByText("Delegated by Beta Solutions")).toBeTruthy();

    // Customer name must not be present
    expect(screen.queryByText("Super Sensitive VIP Client")).toBeNull();
  });

  // ==========================================================================
  // 6. MULTI-ORG RENDERING: Respects active organization context
  // ==========================================================================
  it("switches displayed relationship when active org context changes", async () => {
    // Context 1: Active Org A (Owner)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "OWNER",
        callerOrgId: "org-a",
        canDelegate: true,
        canTerminate: true,
        candidateOrgs: [],
        delegations: [],
      }),
    });

    const { unmount } = render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      expect(screen.getByText("Collaboration")).toBeTruthy();
    });
    unmount();

    // Context 2: Active Org B (Direct Delegate)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "DIRECT_DELEGATE",
        callerOrgId: "org-b",
        canDelegate: true,
        canTerminate: false,
        candidateOrgs: [],
        delegations: [
          {
            id: "del-ab-01",
            taskId: "task-01",
            parentDelegationId: null,
            delegatedByOrgId: "org-a",
            delegatedByOrgName: "Acme Corp",
            delegatedToOrgId: "org-b",
            delegatedToOrgName: "Beta Solutions",
            status: "active",
            notes: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      expect(screen.getByText("Acme Corp")).toBeTruthy();
    });
  });

  // ==========================================================================
  // 7. ARBITRARY DEPTH: Immediate delegator is shown without leaking distant ancestors
  // ==========================================================================
  it("renders immediate delegator at depth 4 without leaking distant ancestors", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        relationship: "DOWNSTREAM_DELEGATE",
        callerOrgId: "org-d",
        canDelegate: true,
        canTerminate: false,
        candidateOrgs: [],
        delegations: [
          {
            id: "del-cd-01",
            taskId: "task-01",
            parentDelegationId: "del-bc-01",
            delegatedByOrgId: "org-c",
            delegatedByOrgName: "Gamma Services",
            delegatedToOrgId: "org-d",
            delegatedToOrgName: "Delta Logistics",
            status: "active",
            notes: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });

    render(createElement(TaskDelegationManager, { taskId: "task-01" }));

    await waitFor(() => {
      expect(screen.getByText("Gamma Services")).toBeTruthy();
    });

    // Root owner Org A and intermediate Org B must NOT be rendered
    expect(screen.queryByText("Acme Corp")).toBeNull();
    expect(screen.queryByText("Beta Solutions")).toBeNull();
  });
});
