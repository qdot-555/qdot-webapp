// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import GoodsServiceFormDialog from "@/app/catalogue/products-and-services/GoodsServiceFormDialog";

describe("multi-media upload", () => {
  it("passes uploaded video through to onSubmit", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit,
        initialValues: null,
      })
    );

    await user.type(screen.getByLabelText("*Product Name"), "Steel pipe");
    await user.type(screen.getByLabelText("*HSN/SAC"), "7304");
    await user.type(screen.getByLabelText("Selling Price"), "100");

    const video = new File(["fake-bytes"], "clip.mp4", { type: "video/mp4" });
    await user.upload(screen.getByLabelText(/Images & Videos/), [video]);

    // Thumbnail with a remove control appears once the file is processed.
    await waitFor(() =>
      expect(screen.getByLabelText("Remove clip.mp4")).toBeTruthy()
    );

    // Header and footer both carry the submit button, as in the reference UI.
    await user.click(screen.getAllByRole("button", { name: "Add Item" })[0]);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const values = onSubmit.mock.calls[0][0];
    expect(values.media).toHaveLength(1);
    expect(values.media[0].kind).toBe("video");
    expect(values.media[0].name).toBe("clip.mp4");
    expect(values.media[0].dataUrl.startsWith("data:video/mp4;base64,")).toBe(true);

    // The table's amount columns are derived on save, not typed in.
    expect(values.taxableValue).toBe("100.00");
    expect(values.total).toBe("100.00");
  });

  it("rejects a video over the size cap", async () => {
    const { toast } = await import("sonner");
    const user = userEvent.setup();

    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
      })
    );

    const big = new File([new Uint8Array(3 * 1024 * 1024)], "big.mp4", {
      type: "video/mp4",
    });
    await user.upload(screen.getByLabelText(/Images & Videos/), [big]);

    await waitFor(() =>
      expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
        expect.stringContaining("videos must be under")
      )
    );
  });
});
