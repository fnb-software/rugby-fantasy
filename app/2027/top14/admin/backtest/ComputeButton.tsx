'use client';
import { useState } from 'react';

// Starts a section's computations, which block the page for a few seconds
const ComputeButton = ({
  label,
  onCompute,
}: {
  label: string;
  onCompute: () => void;
}) => {
  const [computing, setComputing] = useState(false);
  const compute = async () => {
    setComputing(true);
    // lets the browser show "Computing…" before the work blocks it
    await new Promise((resolve) => setTimeout(resolve, 50));
    onCompute();
  };
  return (
    <div>
      <button
        onClick={compute}
        disabled={computing}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {computing ? 'Computing…' : label}
      </button>
    </div>
  );
};

export default ComputeButton;
