// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TaskCard } from "@/components/board/TaskCard";
import { TaskCustomersSection } from "@/components/customers/TaskCustomersSection";
import type { TaskDTO } from "@/components/board/board-types";

vi.mock("@dnd-kit/sortable", () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: undefined,
    isDragging: false,
  }),
}));

afterEach(cleanup);

const baseTask: TaskDTO = {
  id: "task-1",
  title: "File GSTR-3B for June",
  columnId: "col-1",
  position: 0,
  priority: "medium",
  customers: [
    {
      id: "cust-1",
      customerName: "Acme Traders",
      companyName: "Acme Pvt Ltd",
      email: "acme@example.com",
      phoneNumber: "+91 90000 00001",
      gstin: "29ABCDE1234F1Z5",
    },
  ],
};

describe("credentials shortcut on task board and task sheet", () => {
  it("opens customer credentials from TaskCard without triggering card open", () => {
    const onOpenTask = vi.fn();
    const onOpenCustomerCredentials = vi.fn();

    render(
      createElement(TaskCard, {
        task: baseTask,
        onClick: onOpenTask,
        onOpenCustomerCredentials,
      })
    );

    const shortcut = screen.getByRole("button", { name: /open acme traders credentials/i });
    fireEvent.click(shortcut);

    expect(onOpenCustomerCredentials).toHaveBeenCalledTimes(1);
    expect(onOpenCustomerCredentials).toHaveBeenCalledWith(
      baseTask.customers,
      "cust-1",
      "File GSTR-3B for June"
    );
    expect(onOpenTask).not.toHaveBeenCalled();
  });

  it("hides credentials shortcut on TaskCard when callback is omitted", () => {
    render(
      createElement(TaskCard, {
        task: baseTask,
        onClick: vi.fn(),
      })
    );

    expect(screen.queryByRole("button", { name: /credentials/i })).toBeNull();
  });

  it("opens customer credentials from TaskCustomersSection without triggering detail sheet", () => {
    const onViewCustomer = vi.fn();
    const onOpenCredentials = vi.fn();

    render(
      createElement(TaskCustomersSection, {
        customers: [
          {
            id: "cust-1",
            customerName: "Acme Traders",
            companyName: "Acme Pvt Ltd",
            email: "acme@example.com",
            phoneNumber: "+91 90000 00001",
            gstin: "29ABCDE1234F1Z5",
          },
        ],
        onViewCustomer,
        onOpenCredentials,
      })
    );

    const shortcut = screen.getByRole("button", { name: /open acme traders credentials/i });
    fireEvent.click(shortcut);

    expect(onOpenCredentials).toHaveBeenCalledWith("cust-1");
    expect(onViewCustomer).not.toHaveBeenCalled();
  });
});
