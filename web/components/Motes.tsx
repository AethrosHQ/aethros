// Deterministic drifting aether motes (no randomness, so server and client markup match).
export function Motes({ count = 18 }: { count?: number }) {
  return (
    <div className="motes" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${((i * 13) % 70) / 10}s`,
            animationDuration: `${6 + ((i * 7) % 5)}s`,
            opacity: 0,
          }}
        />
      ))}
    </div>
  );
}
