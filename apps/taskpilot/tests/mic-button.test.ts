// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MicButton } from "@/components/dashboard/assistant/MicButton";

/** A recorder whose start() throws, as some browsers do for a format they listed. */
class RefusingRecorder {
  static isTypeSupported = () => true;
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: MediaStream) {}
  start() {
    throw new DOMException("refused", "NotSupportedError");
  }
  stop() {}
}

describe("the microphone button", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lets go of the microphone, says why, and stays usable when recording cannot start", async () => {
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }) as unknown as MediaStream);
    vi.stubGlobal("MediaRecorder", RefusingRecorder);
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    const onProblem = vi.fn();
    const user = userEvent.setup();
    render(createElement(MicButton, { onText: () => {}, onProblem }));

    await user.click(screen.getByRole("button", { name: "Speak instead of typing" }));
    expect(stopTrack).toHaveBeenCalled();
    expect(onProblem).toHaveBeenLastCalledWith("This browser can't record here. Type it instead.");

    // Not stuck: a second tap asks for the microphone again.
    await user.click(screen.getByRole("button", { name: "Speak instead of typing" }));
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });
});
