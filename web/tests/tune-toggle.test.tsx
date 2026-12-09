import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const played: string[] = [];
let paused = 0;

class FakeAudio {
  loop = false;
  volume = 1;
  constructor(public src: string) {}
  async play() {
    played.push(this.src);
  }
  pause() {
    paused++;
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  played.length = 0;
  paused = 0;
});

async function load(url: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_TUNE_URL", url);
  vi.stubGlobal("Audio", FakeAudio);
  return (await import("../app/components/namesake/tune-toggle")).TuneToggle;
}

test("without a tune URL there is no button", async () => {
  const TuneToggle = await load("");
  render(<TuneToggle />);
  expect(screen.queryByRole("button")).toBeNull();
});

test("the tune plays only after a tap, and a second tap pauses it", async () => {
  const TuneToggle = await load("https://media.example/tune.mp3");
  render(<TuneToggle />);
  expect(played).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Play a tune" }));
  expect(played).toEqual(["https://media.example/tune.mp3"]);
  fireEvent.click(screen.getByRole("button", { name: "Sound on" }));
  expect(paused).toBeGreaterThan(0);
});
