/**
 * The struck obol, reduced to line work for the UI chrome: an irregular coin rim, an off-centre die
 * ring, the hooded Shade in relief, and one small gold dot (the only gold outside the art).
 */
export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden fill="none">
      <path
        d="M16.8 1.6C23.3 1.8 28.9 6 30.4 12C30.7 12.7 30.8 13.4 30.8 14.1C31.4 21.1 27.4 28.2 20.4 30.4C13.8 32.4 6.3 29.7 2.9 23.4C-0.1 17.6 1.6 9.5 6.9 5.2C9.6 3 13 1.5 16.8 1.6Z"
        stroke="#E6EDF3"
        strokeWidth="1.5"
      />
      <path
        d="M16.5 5.2C22.1 5.1 26.8 9.3 27.3 14.9C27.8 20.7 23.9 26.5 17.9 27.5C12.1 28.5 6.4 25 5.3 19.2C4.3 13.9 6.8 8.5 11.6 6.3C13.1 5.6 14.8 5.25 16.5 5.2Z"
        stroke="#5B6573"
        strokeWidth="1"
      />
      <path
        d="M15.8 8.6C19.5 8.6 21.7 11.3 21.7 14.9C21.7 18.5 21.4 21.1 22.2 23.6C19.4 24.1 16.3 23.9 13.8 22.8C11.3 21.7 10 19.6 10 16.9V14.6C10 11.1 12.3 8.6 15.8 8.6Z"
        fill="#E6EDF3"
      />
      <ellipse cx="15.7" cy="15.2" rx="3.6" ry="3.3" fill="#07090D" />
      <circle cx="14.5" cy="15.4" r="0.8" fill="#7FE7F2" />
      <circle cx="16.9" cy="15.4" r="0.8" fill="#7FE7F2" />
      <circle cx="26.2" cy="5.6" r="1.6" fill="#E3A92F" />
    </svg>
  );
}
