import React, { useEffect } from "react";

function Profile({ load }: { load: () => Promise<void> }) {
  // ruleid: use-effect-async
  useEffect(async () => {
    await load();
  }, [load]);

  // ruleid: use-effect-async
  React.useEffect(async () => {
    await load();
  }, [load]);

  // ok: use-effect-async
  useEffect(() => {
    async function run() {
      await load();
    }
    run();
  }, [load]);

  return <p>Profile</p>;
}
