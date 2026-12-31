"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const ProbeDetails = dynamic(
  () => import("./MobilePerfProbeDetails").then(module => module.MobilePerfProbeDetails),
  { ssr: false },
);

export function MobilePerfProbe() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    setEnabled(new URLSearchParams(window.location.search).get("perf") === "1");
  }, []);

  return enabled ? <ProbeDetails /> : null;
}
