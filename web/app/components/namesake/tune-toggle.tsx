"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

// The audio file is not in the repo. It is served from NEXT_PUBLIC_TUNE_URL.
// Without that setting there is no button. Off until the visitor taps.
const TUNE_URL = process.env.NEXT_PUBLIC_TUNE_URL;

export function TuneToggle() {
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  if (!TUNE_URL) return null;

  function toggle() {
    audio.current ??= Object.assign(new Audio(TUNE_URL), {
      loop: true,
      volume: 0.4,
    });
    if (on) audio.current.pause();
    else void audio.current.play().catch(console.error);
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
