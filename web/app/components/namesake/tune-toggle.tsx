"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

// A slow A-minor pentatonic pluck over a low drone, made in the browser.
// No audio file: nothing to license. Off until the visitor taps.
const NOTES = [220, 261.63, 329.63, 392, 329.63, 261.63, 196, 261.63];
const STEP_MS = 900;

export function TuneToggle() {
  const [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => () => stop.current?.(), []);

  function start() {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0.08;
    master.connect(ctx.destination);

    const drone = ctx.createOscillator();
    drone.frequency.value = 110;
    drone.connect(master);
    drone.start();

    let i = 0;
    function pluck() {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = NOTES[i++ % NOTES.length];
      env.gain.setValueAtTime(0.9, ctx.currentTime);
      env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.6);
      osc.connect(env).connect(master);
      osc.start();
      osc.stop(ctx.currentTime + 1.7);
    }
    pluck();
    const timer = setInterval(pluck, STEP_MS);
    stop.current = () => {
      clearInterval(timer);
      void ctx.close();
    };
  }

  function toggle() {
    if (on) {
      stop.current?.();
      stop.current = null;
    } else {
      start();
    }
    setOn(!on);
  }

  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 gap-2 text-muted-foreground"
      aria-pressed={on}
      onClick={toggle}
    >
      {on ? (
        <Volume2 aria-hidden className="size-4" />
      ) : (
        <VolumeOff aria-hidden className="size-4" />
      )}
      {on ? "Sound on" : "Play a tune"}
    </Button>
  );
}
