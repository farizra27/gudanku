'use client';

import AppError from './error';

export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="id">
      <body style={{ background: '#f1f5f9', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
        <AppError {...props} />
      </body>
    </html>
  );
}
