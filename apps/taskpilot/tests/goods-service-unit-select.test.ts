// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import GoodsServiceFormDialog from "@/app/catalogue/products-and-services/GoodsServiceFormDialog";

/** The unit list's options; the form's native selects (GST treatment) have no aria-label. */
const unitOptions = () =>
  screen
    .getAllByRole("option")
    .map((o) => o.getAttribute("aria-label"))
    .filter((n): n is string => n !== null);

function renderForm() {
  return render(
    createElement(GoodsServiceFormDialog, {
      open: true,
      onOpenChange: () => {},
      onSubmit: vi.fn(),
      initialValues: null,
    })
  );
}

describe("primary unit picker", () => {
  it("lists units, filters them and stores the code", async () => {
    const user = userEvent.setup();
    renderForm();

    const field = screen.getByLabelText("Primary Unit");
    await user.click(field);

    // The units the reference surfaces first are all offered, in that order.
    const first = [
      "OTH OTHERS",
      "PCS PIECES",
      "NOS NUMBERS",
      "KGS KILOGRAMS",
      "UNT UNITS",
      "BOX BOX",
      "PAC PACKS",
      "EACH EACH",
    ];
    await waitFor(() => expect(unitOptions().length).toBeGreaterThan(0));
    const names = unitOptions();
    expect(names.slice(0, first.length)).toEqual(first);

    // Typing narrows the list by code or long form.
    await user.type(field, "kilo");
    await waitFor(() =>
      expect(unitOptions()).toEqual(["KGS KILOGRAMS", "KLR KILOLITRE", "KME KILOMETRE"])
    );

    await user.click(screen.getByRole("option", { name: /KILOGRAMS/ }));

    // The field then reads back the way the list renders it.
    await waitFor(() => expect((field as HTMLInputElement).value).toBe("KGS KILOGRAMS"));
  });
});
