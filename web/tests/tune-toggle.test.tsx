import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { TuneToggle } from "../app/components/namesake/tune-toggle";

const created: { closed: boolean }[] = [];

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  state = { closed: false };
  constructor() {
    created.push(this.state);
  }
  createGain() {
    const node = {
      gain: {
        value: 0,
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect: (next: unknown) => next,
    };
    return node;
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      type: "",
      connect: (next: unknown) => next,
      start() {},
      stop() {},
    };
  }
  async close() {
    this.state.closed = true;
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  created.length = 0;
});

test("the tune is off until tapped, and tapping again stops it", () => {
  vi.stubGlobal("AudioContext", FakeAudioContext);
  render(<TuneToggle />);
  expect(created).toHaveLength(0);
  const button = screen.getByRole("button", { name: "Play a tune" });
  expect(button.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(button);
  expect(created).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Sound on" }));
  expect(created[0].closed).toBe(true);
});
