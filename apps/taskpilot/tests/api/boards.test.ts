import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mock dependencies before importing the route
vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(),
  getUserContext: vi.fn(),
}));

vi.mock("@/data/store", () => ({
  db: {
    select: vi.fn(),
    transaction: vi.fn(),
  },
}));

import { POST, GET } from "@/app/api/boards/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns } from "@/db/schema";

describe("Boards API - /api/boards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("POST /api/boards - Default Columns Creation", () => {
    const mockUser = { id: "user-123", email: "user@example.com" };
    const mockWorkspace = {
      id: "ws-123",
      type: "organization" as const,
      name: "Engineering",
      slug: "eng",
      role: "owner" as const,
      orgId: "org-123",
    };

    it("returns 401 Unauthorized if user is not logged in", async () => {
      vi.mocked(getServerUser).mockResolvedValue(null);

      const req = new NextRequest("http://localhost:3000/api/boards", {
        method: "POST",
        body: JSON.stringify({ name: "Sprint Board" }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.ok).toBe(false);
      expect(data.error).toBe("Unauthorized");
    });

    it("returns 400 if user has no active workspace", async () => {
      vi.mocked(getServerUser).mockResolvedValue(mockUser as any);
      vi.mocked(getUserContext).mockResolvedValue({
        id: mockUser.id,
        email: mockUser.email,
        profile: null,
        activeWorkspace: null,
      } as any);

      const req = new NextRequest("http://localhost:3000/api/boards", {
        method: "POST",
        body: JSON.stringify({ name: "Sprint Board" }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.ok).toBe(false);
      expect(data.error).toContain("No active workspace");
    });

    it("returns 400 if board name is empty or missing", async () => {
      vi.mocked(getServerUser).mockResolvedValue(mockUser as any);
      vi.mocked(getUserContext).mockResolvedValue({
        id: mockUser.id,
        email: mockUser.email,
        profile: null,
        activeWorkspace: mockWorkspace,
      } as any);

      const req = new NextRequest("http://localhost:3000/api/boards", {
        method: "POST",
        body: JSON.stringify({ name: "" }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.ok).toBe(false);
      expect(data.error).toBe("Board name is required");
    });

    it("creates a new board and exactly three default columns in a transaction and returns them", async () => {
      vi.mocked(getServerUser).mockResolvedValue(mockUser as any);
      vi.mocked(getUserContext).mockResolvedValue({
        id: mockUser.id,
        email: mockUser.email,
        profile: null,
        activeWorkspace: mockWorkspace,
      } as any);

      const createdBoard = { id: "board-new-123", name: "Product Launch" };
      const createdCols = [
        { id: "col-1", name: "To Do", position: 0, columnKind: "backlog" },
        { id: "col-2", name: "In Progress", position: 1, columnKind: "active" },
        { id: "col-3", name: "Done", position: 2, columnKind: "done" },
      ];

      let insertedBoardValues: any = null;
      let insertedColumnValues: any = null;

      vi.mocked(db.transaction).mockImplementation(async (callback: any) => {
        const mockTx = {
          insert: vi.fn((table) => {
            if (table === boards) {
              return {
                values: vi.fn((vals) => {
                  insertedBoardValues = vals;
                  return {
                    returning: vi.fn().mockResolvedValue([createdBoard]),
                  };
                }),
              };
            }
            if (table === columns) {
              return {
                values: vi.fn((vals) => {
                  insertedColumnValues = vals;
                  return {
                    returning: vi.fn().mockResolvedValue(createdCols),
                  };
                }),
              };
            }
            throw new Error("Unexpected table");
          }),
        };
        return callback(mockTx);
      });

      const req = new NextRequest("http://localhost:3000/api/boards", {
        method: "POST",
        body: JSON.stringify({ name: "Product Launch" }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(201);
      expect(data.ok).toBe(true);
      expect(data.board.id).toBe("board-new-123");
      expect(data.board.name).toBe("Product Launch");
      expect(data.board.columns).toEqual(createdCols);

      // Verify board was inserted with correct workspace and org
      expect(insertedBoardValues).toEqual({
        name: "Product Launch",
        workspaceId: "ws-123",
        orgId: "org-123",
      });

      // Verify exactly three default columns were created for the new board
      expect(insertedColumnValues).toBeDefined();
      expect(Array.isArray(insertedColumnValues)).toBe(true);
      expect(insertedColumnValues).toHaveLength(3);

      expect(insertedColumnValues).toEqual([
        {
          boardId: "board-new-123",
          name: "To Do",
          position: 0,
          columnKind: "backlog",
        },
        {
          boardId: "board-new-123",
          name: "In Progress",
          position: 1,
          columnKind: "active",
        },
        {
          boardId: "board-new-123",
          name: "Done",
          position: 2,
          columnKind: "done",
        },
      ]);
    });
  });

  describe("GET /api/boards", () => {
    it("returns 401 Unauthorized if user is not logged in", async () => {
      vi.mocked(getServerUser).mockResolvedValue(null);

      const req = new NextRequest("http://localhost:3000/api/boards");
      const res = await GET(req);
      const data = await res.json();

      expect(res.status).toBe(401);
      expect(data.ok).toBe(false);
      expect(data.error).toBe("Unauthorized");
    });
  });
});
