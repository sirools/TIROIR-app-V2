import type { AppProps } from 'next/app'

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Component {...pageProps} />
      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; }
        body {
          min-height: 100vh;
          background: #05070f;
          color: #e9eef9;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        a { color: inherit; }
      `}</style>
    </>
  )
}
