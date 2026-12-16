import type { AppProps } from 'next/app'
import { GeistSans } from 'geist/font/sans'

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Component {...pageProps} />
      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; }
        :root {
          color-scheme: dark;
          --bg: #04060b;
          --panel: #0c111c;
          --panel-up: #10172a;
          --line: #1a2136;
          --line-up: #262f44;
          --ink: #f5f7ff;
          --muted: #9aa3b8;
          --sky: #86a2ff;
          --flame: #6db5fa;
          --blue: #2f5bff;
          --blue-up: #4a72ff;
        }
        html, body { margin: 0; padding: 0; }
        html { scroll-behavior: smooth; scroll-padding-top: 88px; }
        body {
          min-height: 100vh;
          background: var(--bg);
          color: var(--ink);
          font-family: ${GeistSans.style.fontFamily}, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        a { color: inherit; }
        :focus-visible { outline: 2px solid var(--sky); outline-offset: 3px; }
        @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
      `}</style>
    </>
  )
}
